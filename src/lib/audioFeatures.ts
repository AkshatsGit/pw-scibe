import { AudioAnalysis, AudioSegment } from '@/types/scribe';

/**
 * Decodes an uploaded or preset audio Blob/File using Web Audio API and
 * extracts waveform bars, 32 energy bins, and speech-cadence segments.
 */
export async function analyzeAudioBlob(blob: Blob): Promise<AudioAnalysis> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    return extractAudioFeatures(audioBuffer);
  } finally {
    await ctx.close();
  }
}

export function extractAudioFeatures(audioBuffer: AudioBuffer): AudioAnalysis {
  const channelData = audioBuffer.getChannelData(0);
  const durationSec = audioBuffer.duration;
  const totalSamples = channelData.length;

  // 1. 96 bars for UI waveform visualizer
  const waveformBars = 96;
  const barSize = Math.max(1, Math.floor(totalSamples / waveformBars));
  const waveform: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < waveformBars; i++) {
    const start = i * barSize;
    const end = Math.min(totalSamples, start + barSize);
    let sumSq = 0;
    for (let j = start; j < end; j += 4) {
      const v = channelData[j];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, (end - start) / 4));
    if (rms > maxPeak) maxPeak = rms;
    waveform.push(rms);
  }
  const normWaveform = waveform.map((v) => Math.min(1, Number((v / maxPeak).toFixed(3))));

  // 2. 32 energy bins for TF.js Student model
  const numBins = 32;
  const binSize = Math.max(1, Math.floor(totalSamples / numBins));
  const energyBins: number[] = [];
  for (let i = 0; i < numBins; i++) {
    const start = i * binSize;
    const end = Math.min(totalSamples, start + binSize);
    let sumSq = 0;
    for (let j = start; j < end; j += 8) {
      const v = channelData[j];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, (end - start) / 8));
    energyBins.push(Math.min(1, Number((rms / maxPeak).toFixed(4))));
  }

  // 3. Detect prosody segments (active speech windows separated by pauses)
  const segments: AudioSegment[] = [];
  const threshold = 0.14;
  let inSeg = false;
  let segStart = 0;
  let segEnergySum = 0;
  let segCount = 0;

  for (let i = 0; i < numBins; i++) {
    const t = (i / numBins) * durationSec;
    const e = energyBins[i];
    if (e >= threshold && !inSeg) {
      inSeg = true;
      segStart = t;
      segEnergySum = e;
      segCount = 1;
    } else if (e >= threshold && inSeg) {
      segEnergySum += e;
      segCount++;
    } else if (e < threshold && inSeg) {
      const segEnd = t;
      if (segEnd - segStart >= 0.4) {
        segments.push({
          start_sec: Number(segStart.toFixed(2)),
          end_sec: Number(segEnd.toFixed(2)),
          energy: Number((segEnergySum / segCount).toFixed(2)),
        });
      }
      inSeg = false;
    }
  }
  if (inSeg) {
    segments.push({
      start_sec: Number(segStart.toFixed(2)),
      end_sec: Number(durationSec.toFixed(2)),
      energy: Number((segEnergySum / Math.max(1, segCount)).toFixed(2)),
    });
  }

  // Fallback uniform segments if audio is continuous or very quiet
  if (segments.length < 3) {
    segments.length = 0;
    const count = 5;
    const step = durationSec / count;
    for (let i = 0; i < count; i++) {
      segments.push({
        start_sec: Number((i * step + 0.15).toFixed(2)),
        end_sec: Number(((i + 1) * step - 0.15).toFixed(2)),
        energy: 0.65,
      });
    }
  }

  return {
    durationSec,
    waveform: normWaveform,
    energyBins,
    segments,
  };
}

/**
 * Clamps annotation timestamps cleanly to [0, durationSec] while preserving
 * Gemini's exact spoken-word timing (including simultaneous highlight + writing).
 */
export function alignPlanToAudioDuration<T extends { annotations: Array<{ start_sec: number; end_sec: number }> }>(
  plan: T,
  durationSec: number
): T {
  if (!plan.annotations || plan.annotations.length === 0 || durationSec <= 0) {
    return plan;
  }

  const maxEnd = Math.max(...plan.annotations.map((a) => a.end_sec));
  const scale = maxEnd > durationSec * 1.15 ? durationSec / Math.max(1, maxEnd) : 1;

  const aligned = plan.annotations.map((ev) => {
    const start = Math.max(0, Math.min(durationSec - 0.25, ev.start_sec * scale));
    const end = Math.max(start + 0.3, Math.min(durationSec, ev.end_sec * scale));
    return {
      ...ev,
      start_sec: Number(start.toFixed(2)),
      end_sec: Number(end.toFixed(2)),
    };
  });

  return { ...plan, annotations: aligned };
}

