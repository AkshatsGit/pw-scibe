import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { AnnotationPlan } from '@/types/scribe';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Short-lived per-key cache of valid generateContent models from v1beta/models
const modelsCache = new Map<string, { ts: number; models: string[] }>();

async function getAvailableGeminiModels(apiKey: string): Promise<string[]> {
  const cached = modelsCache.get(apiKey);
  if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
    return cached.models;
  }
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const raw = Array.isArray(data.models) ? data.models : [];
    const usable: string[] = raw
      .filter(
        (m: { name?: string; supportedGenerationMethods?: string[] }) =>
          m.name &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          m.name.includes('gemini-') &&
          !m.name.includes('gemini-2.5') &&
          !m.name.includes('embedding') &&
          !m.name.includes('imagen') &&
          !m.name.includes('veo') &&
          !m.name.includes('tts') &&
          !m.name.includes('image') &&
          !m.name.includes('robotics') &&
          !m.name.includes('computer-use') &&
          !m.name.includes('transcribe') &&
          !m.name.includes('nano-banana')
      )
      .map((m: { name: string }) => m.name.replace(/^models\//, ''))
      .sort((a: string, b: string) => {
        // Prefer latest Gemini 4 & 3.8-flash models first; deprioritize older 2.x & flash-lite
        const score = (id: string) => {
          const isPreview = id.includes('preview') || id.includes('exp') ? 4 : 0;
          const isLatest = id.includes('-latest') ? 10 : 0;
          const tier =
            id.includes('gemini-3.7') && !id.includes('lite')
              ? 0
              : id.includes('gemini-3.7')
              ? 1
              : id.includes('gemini-4-hydrogen') || id.includes('gemini-4-neon')
              ? 2
              : id.includes('gemini-4-carbon')
              ? 3
              : id.includes('gemini-4')
              ? 4
              : id.includes('gemini-3.8-flash')
              ? 5
              : id.includes('gemini-3') && !id.includes('lite')
              ? 6
              : id.includes('2.5-pro')
              ? 7
              : id.includes('2.5-flash') && !id.includes('lite')
              ? 8
              : id.includes('flash-lite')
              ? 10
              : 9;
          return tier + isPreview + isLatest;
        };
        return score(a) - score(b);
      });
    modelsCache.set(apiKey, { ts: Date.now(), models: usable });
    return usable;
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      imageBase64,
      imageMimeType = 'image/png',
      audioBase64,
      audioMimeType = 'audio/wav',
      whitespaceZones = [],
      durationSec = 15,
      modelName = 'gemini-3.7-flash',
      apiKey: clientApiKey,
    } = body;

    const apiKey = clientApiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Missing GEMINI_API_KEY. Add it in .env.local or paste your Gemini API key in the Studio Settings.',
          code: 'MISSING_API_KEY',
        },
        { status: 400 }
      );
    }

    if (!imageBase64 || !audioBase64) {
      return NextResponse.json(
        { error: 'Both question image and teacher audio are required.' },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });

    const cleanImage = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const cleanAudio = audioBase64.replace(/^data:[^;]+;base64,/, '');

    // Normalize browser audio MIME types for Gemini multimodal input
    const rawAudioMime = String(audioMimeType || 'audio/mp3').toLowerCase();
    const normalizedAudioMime =
      rawAudioMime === 'audio/mpeg' || rawAudioMime === 'audio/mpga'
        ? 'audio/mp3'
        : rawAudioMime === 'audio/x-wav' || rawAudioMime === 'audio/wave'
        ? 'audio/wav'
        : rawAudioMime === 'audio/x-m4a' || rawAudioMime === 'audio/m4a'
        ? 'audio/mp4'
        : rawAudioMime;

    const systemPrompt = `You are PW-Scribe AI, an expert Physics Wallah smartboard teacher & lecture choreographer.
Listen carefully to the ${durationSec.toFixed(1)}s teacher narration audio and inspect the question slide image.
Detected safe whitespace zones (normalized 0..1 [x, y, w, h]): ${JSON.stringify(whitespaceZones)}

Produce a rich, frame-accurate, time-synced JSON AnnotationPlan:
1. Sync every annotation's start_sec and end_sec [0..${durationSec.toFixed(1)}] to the EXACT moment the teacher speaks about that term, option, or equation step.
2. highlight_box & circle_term: Highlight key phrases, numbers, and MCQ options ONE BY ONE while spoken (auto-erases after end_sec so the board stays clean). Use tight norm_bbox [x, y, w, h] around the exact words/options in the image.
3. magnify_option: Whenever the teacher reads, checks, or discusses an MCQ option (A/B/C/D), emit a magnify_option with a tight norm_bbox [x, y, w, h] over that option in the image so it zooms in cleanly while spoken. Set "is_correct": true and "color": "#16A34A" on the final right option!
4. handwrite_text & handwrite_equation: Write step-by-step derivations inside safe whitespace_zones ONLY (never over the question text). Increment norm_pos[1] (y) by >= 0.11 per line, keep each line <= 42 chars.
   - Spoken-order math: use sqrt(...) when the teacher says "under root" THEN digits; use post_sqrt(...) when the teacher says digits THEN "under root"; use ^2 for squares.
5. Set "transient": true on side hypotheticals ("if there was...", "suppose...") so they appear in a dashed scratchpad pill and auto-erase after end_sec.
6. draw_arrow: Connect key terms in the question to solution steps when helpful.
7. answer_box: Put the final answer in a green (#16A34A) answer_box at the end.

Return STRICT JSON:
{"problem_transcription":"concise transcription of problem","solved_steps_summary":["step 1","step 2"],"whitespace_zones":${JSON.stringify(whitespaceZones)},"annotations":[{"id":"evt_1","start_sec":0.5,"end_sec":2.5,"type":"highlight_box|circle_term|magnify_option|handwrite_text|handwrite_equation|draw_arrow|answer_box","label":"short label","text":"...","norm_bbox":[x,y,w,h],"norm_pos":[x,y],"from_norm":[x,y],"to_norm":[x,y],"color":"#FACC15|#111827|#1D4ED8|#DC2626|#16A34A","is_correct":false,"transient":false}]}`;

    const runModel = async (targetModel: string): Promise<string> => {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              { inlineData: { mimeType: imageMimeType, data: cleanImage } },
              { inlineData: { mimeType: normalizedAudioMime, data: cleanAudio } },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          maxOutputTokens: 4096,
        },
      });
      return response.text ?? '';
    };

    const gStart = Date.now();
    let usedModel = modelName;
    let rawText = '';

    try {
      rawText = await runModel(modelName);
    } catch (primaryErr: unknown) {
      const msg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : '';
      const isTransientOrMissing =
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('high demand') ||
        msg.includes('429') ||
        msg.includes('resource_exhausted') ||
        msg.includes('quota') ||
        msg.includes('404') ||
        msg.includes('not_found');

      if (!isTransientOrMissing) {
        throw primaryErr;
      }

      // Automatically fall back across all available models on the user's API key
      // in fast parallel batches of 3 so 503/429 spikes resolve in seconds without timing out
      const candidates = (await getAvailableGeminiModels(apiKey)).filter((m) => m !== modelName);
      // Ensure reliable fast flash-lite fallbacks are always included even if ranked lower
      const guaranteedFallbacks = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
      for (const gf of guaranteedFallbacks) {
        if (gf !== modelName && !candidates.includes(gf)) candidates.push(gf);
      }

      let succeeded = false;
      let lastErr: unknown = primaryErr;
      for (let i = 0; i < Math.min(candidates.length, 9); i += 3) {
        const batch = candidates.slice(i, i + 3);
        try {
          const winner = await Promise.any(
            batch.map(async (altModel) => {
              const txt = await runModel(altModel);
              return { altModel, txt };
            })
          );
          rawText = winner.txt;
          usedModel = winner.altModel;
          succeeded = true;
          break;
        } catch (aggErr: unknown) {
          if (aggErr instanceof AggregateError && aggErr.errors.length > 0) {
            lastErr = aggErr.errors[0];
          } else {
            lastErr = aggErr;
          }
        }
      }
      if (!succeeded) {
        throw lastErr;
      }
    }

    const geminiMs = Date.now() - gStart;
    const parsed = JSON.parse(rawText) as AnnotationPlan;

    if (!parsed.annotations || !Array.isArray(parsed.annotations)) {
      throw new Error('Gemini returned invalid AnnotationPlan JSON.');
    }

    return NextResponse.json({ plan: parsed, modelUsed: usedModel, geminiMs });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Failed to generate annotation plan';
    const lower = rawMsg.toLowerCase();

    if (lower.includes('fetch failed')) {
      return NextResponse.json(
        {
          error:
            'Network error contacting Gemini API ("fetch failed"). Check your internet connection, VPN/proxy, or try switching to Student Mode.',
        },
        { status: 500 }
      );
    }

    if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
      const retryMatch = rawMsg.match(/retry in\s+([0-9hms.]+)/i);
      const retryRaw = retryMatch ? retryMatch[1].replace(/\.\d+s$/, 's') : '';
      const retryStr = retryRaw ? ` Retry in ${retryRaw}.` : '';
      return NextResponse.json(
        {
          code: 'QUOTA_EXCEEDED',
          error: `Daily free-tier quota exceeded for Gemini.${retryStr} Use Student Mode or add another API key in Settings.`,
        },
        { status: 429 }
      );
    }

    return NextResponse.json({ error: rawMsg }, { status: 500 });
  }
}

