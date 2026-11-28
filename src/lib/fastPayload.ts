/**
 * Compresses the question image to max 1024px wide JPEG (0.78 quality)
 * for ~20x faster Gemini API upload without losing text/diagram readability.
 */
/**
 * Renders the question image onto a 1280x720 (16:9) white smartboard canvas using
 * the exact centered aspect-fit from renderScribeFrame(), so every normalized
 * [0..1] coordinate returned by Gemini maps 1:1 to the smartboard canvas.
 */
export function compressImageForAI(img: HTMLImageElement): {
  base64: string;
  mimeType: string;
} {
  const w = 1280;
  const h = 720;
  const origW = img.naturalWidth || img.width || w;
  const origH = img.naturalHeight || img.height || h;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { base64: '', mimeType: 'image/jpeg' };
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  if (origW > 0 && origH > 0) {
    const scale = Math.min(w / origW, h / origH);
    const drawW = origW * scale;
    const drawH = origH * scale;
    ctx.drawImage(img, (w - drawW) / 2, (h - drawH) / 2, drawW, drawH);
  }

  return {
    base64: canvas.toDataURL('image/jpeg', 0.85),
    mimeType: 'image/jpeg',
  };
}

/**
 * Prepares teacher audio for fast AI upload:
 * - Already-compressed formats (MP3, MPEG, M4A, AAC, OGG, WEBM) under 4MB are sent directly
 *   (never inflated into a larger WAV!).
 * - Large uncompressed WAV files (>450KB) are downsampled to 8kHz Mono WAV.
 * - Audio longer than 90s is hard-trimmed to 90s — Gemini rarely improves beyond that
 *   and shorter audio cuts API latency by 30-60%.
 */
export async function compressAudioForAI(blob: Blob): Promise<{
  base64: string;
  mimeType: string;
}> {
  const mime = (blob.type || '').toLowerCase();
  const isAlreadyCompressed =
    mime.includes('mp3') ||
    mime.includes('mpeg') ||
    mime.includes('mp4') ||
    mime.includes('m4a') ||
    mime.includes('aac') ||
    mime.includes('ogg') ||
    mime.includes('opus') ||
    mime.includes('webm');

  // Small compressed files (<650KB) pass straight through — no decode/re-encode
  if ((isAlreadyCompressed && blob.size < 650 * 1024) || blob.size < 450 * 1024) {
    const b64 = await blobToDataUrl(blob);
    return { base64: b64, mimeType: blob.type || 'audio/mp3' };
  }

  const ab = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(ab);
  } finally {
    await ctx.close();
  }

  // Keep full audio duration at 8kHz mono so final answer & late options are never cut off
  const targetRate = 8000;
  const length = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineAudioContext(1, length, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  const ch = rendered.getChannelData(0);

  const wavBlob = encode16kWav(ch, targetRate);
  const b64 = await blobToDataUrl(wavBlob);
  return { base64: b64, mimeType: 'audio/wav' };
}

function encode16kWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const c = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, c * 32767, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result || ''));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

export function fastFingerprint(a: string, b: string): string {
  let h = 2166136261;
  const sampleA = a.slice(0, 512) + a.slice(-256);
  const sampleB = b.slice(0, 512) + b.slice(-256);
  const combined = `${sampleA}|${sampleB}|${a.length}|${b.length}`;
  for (let i = 0; i < combined.length; i++) {
    h ^= combined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

