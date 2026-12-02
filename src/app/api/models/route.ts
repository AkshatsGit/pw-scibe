import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export interface AvailableModel {
  id: string;
  displayName: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const apiKey = body.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { models: [], error: 'Missing GEMINI_API_KEY' },
        { status: 400 }
      );
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`
    );
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { models: [], error: data?.error?.message || 'Failed to list models' },
        { status: res.status }
      );
    }

    const rawModels = Array.isArray(data.models) ? data.models : [];
    const usable: AvailableModel[] = rawModels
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
      .map((m: { name: string; displayName?: string }) => ({
        id: m.name.replace(/^models\//, ''),
        displayName: m.displayName || m.name.replace(/^models\//, ''),
      }))
      // Put latest Gemini 4 & Gemini 3.8 Flash models first; deprioritize older 2.x & flash-lite
      .sort((a: AvailableModel, b: AvailableModel) => {
        const score = (id: string) => {
          const isLatest = id.includes('-latest') ? 10 : 0;
          const isPreview = id.includes('preview') || id.includes('exp') ? 4 : 0;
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
        return score(a.id) - score(b.id);
      });

    return NextResponse.json({ models: usable });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch models';
    return NextResponse.json({ models: [], error: msg }, { status: 500 });
  }
}

