import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { AnnotationPlan, HandwritingFont, HandwritingProfile, PenStyle, SheetGrid } from '@/types/scribe';
import { renderScribeFrame } from './strokeRenderer';

export interface ExportVideoOptions {
  plan: AnnotationPlan;
  image: HTMLImageElement | HTMLCanvasElement | null;
  audioBlob: Blob | null;
  durationSec: number;
  penStyle: PenStyle;
  handwritingFont?: HandwritingFont;
  mimicProfile?: HandwritingProfile | null;
  magnifyScale?: number;
  sheetGrid: SheetGrid;
  onProgress?: (pct: number, stage: string, etaSec?: number) => void;
}

/**
 * Resamples any decoded AudioBuffer to 48kHz (AAC-safe standard rate)
 * so WebCodecs AudioEncoder never rejects 8kHz/16kHz/22.05kHz WAVs.
 */
async function resampleTo48kHz(audioBuffer: AudioBuffer): Promise<AudioBuffer> {
  const targetRate = 48000;
  const channels = Math.min(2, audioBuffer.numberOfChannels);
  if (audioBuffer.sampleRate === targetRate && audioBuffer.numberOfChannels <= 2) {
    return audioBuffer;
  }
  const length = Math.max(1, Math.ceil(audioBuffer.duration * targetRate));
  const offline = new OfflineAudioContext(channels, length, targetRate);
  const src = offline.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

/**
 * Picks the highest-quality H.264 encoder config supported by the browser/CPU.
 */
async function pickBestH264Config(width: number, height: number, fps: number): Promise<VideoEncoderConfig> {
  const candidates: VideoEncoderConfig[] = [
    {
      codec: 'avc1.640028', // H.264 High Profile Level 4.0 (sharpest text/strokes)
      width,
      height,
      bitrate: 10_000_000,
      framerate: fps,
      latencyMode: 'quality',
    },
    {
      codec: 'avc1.4d0028', // H.264 Main Profile Level 4.0
      width,
      height,
      bitrate: 10_000_000,
      framerate: fps,
      latencyMode: 'quality',
    },
    {
      codec: 'avc1.420028', // H.264 Baseline Level 4.0
      width,
      height,
      bitrate: 8_000_000,
      framerate: fps,
      latencyMode: 'quality',
    },
  ];

  for (const cfg of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) return cfg;
    } catch {
      // try next profile
    }
  }
  return candidates[candidates.length - 1];
}

/**
 * Exports a crisp 1080p MP4 (H.264 High Profile + 48kHz AAC) directly in the browser
 * using WebCodecs + mp4-muxer with cached static background and live ETA.
 */
export async function exportLectureVideo(opts: ExportVideoOptions): Promise<{
  blob: Blob;
  filename: string;
  codec: string;
}> {
  const width = 1920;
  const height = 1080;
  const fps = 30;

  const canUseWebCodecs =
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined';

  if (canUseWebCodecs) {
    try {
      return await exportWithWebCodecs({
        ...opts,
        width,
        height,
        fps,
      });
    } catch (err) {
      console.warn('WebCodecs export failed, falling back to MediaRecorder:', err);
    }
  }

  return exportWithMediaRecorder({
    ...opts,
    width,
    height,
    fps,
  });
}

async function exportWithWebCodecs(
  opts: ExportVideoOptions & { width: number; height: number; fps: number }
): Promise<{ blob: Blob; filename: string; codec: string }> {
  const {
    width,
    height,
    fps,
    plan,
    image,
    audioBlob,
    durationSec,
    penStyle,
    handwritingFont,
    mimicProfile,
    magnifyScale,
    sheetGrid,
    onProgress,
  } = opts;

  onProgress?.(2, 'Initializing 1080p H.264 High-Profile + AAC Muxer...');

  let audioBuffer: AudioBuffer | null = null;
  if (audioBlob) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const actx = new AudioCtx();
    try {
      const ab = await audioBlob.arrayBuffer();
      const decoded = await actx.decodeAudioData(ab);
      audioBuffer = await resampleTo48kHz(decoded);
    } finally {
      await actx.close();
    }
  }

  const videoConfig = await pickBestH264Config(width, height, fps);

  // Verify AAC AudioEncoder support before configuring muxer
  let audioConfig: AudioEncoderConfig | null = null;
  if (audioBuffer) {
    const candidateAudio: AudioEncoderConfig = {
      codec: 'mp4a.40.2',
      numberOfChannels: Math.min(2, audioBuffer.numberOfChannels),
      sampleRate: audioBuffer.sampleRate,
      bitrate: 192_000,
    };
    const sup = await AudioEncoder.isConfigSupported(candidateAudio).catch(() => ({ supported: false }));
    if (sup.supported) {
      audioConfig = candidateAudio;
    } else {
      throw new Error('AAC AudioEncoder not supported on this device');
    }
  }

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: audioConfig
      ? {
          codec: 'aac',
          numberOfChannels: audioConfig.numberOfChannels,
          sampleRate: audioConfig.sampleRate,
        }
      : undefined,
    fastStart: 'in-memory',
  });

  let encoderError: unknown = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encoderError = e;
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (audioBuffer && audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => {
        encoderError = e;
      },
    });
    audioEncoder.configure(audioConfig);
  }

  // Pre-render static background (white sheet + grid + question image) ONCE for fast blitting
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext('2d', { alpha: false });
  if (bgCtx) {
    renderScribeFrame(bgCtx, {
      width,
      height,
      currentTimeSec: -1,
      plan: null,
      image,
      penStyle,
      sheetGrid,
      showStylusNib: false,
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const totalFrames = Math.ceil(durationSec * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);
  const exportStartMs = performance.now();

  for (let f = 0; f < totalFrames; f++) {
    if (encoderError) throw encoderError;

    const tSec = f / fps;
    renderScribeFrame(ctx, {
      width,
      height,
      currentTimeSec: tSec,
      plan,
      image,
      penStyle,
      handwritingFont,
      mimicProfile,
      magnifyScale,
      sheetGrid,
      showStylusNib: true,
      cachedBackground: bgCanvas,
    });

    const frame = new VideoFrame(canvas, {
      timestamp: f * frameDurationUs,
      duration: frameDurationUs,
    });

    videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
    frame.close();

    // Yield periodically to keep UI responsive without starving the encoder queue
    if (f % 15 === 0 || f === totalFrames - 1) {
      while (videoEncoder.encodeQueueSize > 24) {
        await new Promise((r) => setTimeout(r, 4));
      }
      await new Promise((r) => setTimeout(r, 0));

      const elapsedSec = (performance.now() - exportStartMs) / 1000;
      const framesDone = Math.max(1, f + 1);
      const etaSec = Math.max(1, Math.round((elapsedSec / framesDone) * (totalFrames - framesDone)));
      onProgress?.(
        Math.min(84, Math.round((framesDone / totalFrames) * 80) + 4),
        `Rendering 1080p HD (${framesDone}/${totalFrames}) • ~${etaSec}s left`,
        etaSec
      );
    }
  }

  // Encode 48kHz AAC AudioBuffer chunks
  if (audioBuffer && audioEncoder) {
    onProgress?.(86, 'Encoding 192kbps AAC teacher audio track...');
    const channels = Math.min(2, audioBuffer.numberOfChannels);
    const sampleRate = audioBuffer.sampleRate;
    const totalSamples = audioBuffer.length;
    const chunkSize = 1024;

    for (let offset = 0; offset < totalSamples; offset += chunkSize) {
      if (encoderError) throw encoderError;
      const frames = Math.min(chunkSize, totalSamples - offset);
      const planarData = new Float32Array(frames * channels);
      for (let ch = 0; ch < channels; ch++) {
        const chData = audioBuffer.getChannelData(ch);
        planarData.set(chData.subarray(offset, offset + frames), ch * frames);
      }
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planarData,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }
    await audioEncoder.flush();
  }

  onProgress?.(95, 'Muxing final MP4 container...');
  await videoEncoder.flush();
  if (encoderError) throw encoderError;
  muxer.finalize();

  const { buffer } = muxer.target;
  const blob = new Blob([buffer], { type: 'video/mp4' });
  onProgress?.(100, 'Export complete!');

  return {
    blob,
    filename: `pw-scribe-lecture-1080p-${Date.now()}.mp4`,
    codec: 'H.264 High + AAC 192k (1080p MP4)',
  };
}

async function exportWithMediaRecorder(
  opts: ExportVideoOptions & { width: number; height: number; fps: number }
): Promise<{ blob: Blob; filename: string; codec: string }> {
  const {
    width,
    height,
    fps,
    plan,
    image,
    audioBlob,
    durationSec,
    penStyle,
    handwritingFont,
    mimicProfile,
    magnifyScale,
    sheetGrid,
    onProgress,
  } = opts;

  onProgress?.(5, 'Starting 1080p MediaRecorder with audio...');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext('2d', { alpha: false });
  if (bgCtx) {
    renderScribeFrame(bgCtx, {
      width,
      height,
      currentTimeSec: -1,
      plan: null,
      image,
      penStyle,
      sheetGrid,
      showStylusNib: false,
    });
  }

  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  // Mix in teacher audio track so MediaRecorder fallback ALSO has full audio
  let actx: AudioContext | null = null;
  let audioSrc: AudioBufferSourceNode | null = null;
  if (audioBlob) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      actx = new AudioCtx();
      const ab = await audioBlob.arrayBuffer();
      const decoded = await actx.decodeAudioData(ab);
      const dest = actx.createMediaStreamDestination();
      audioSrc = actx.createBufferSource();
      audioSrc.buffer = decoded;
      audioSrc.connect(dest);
      tracks.push(...dest.stream.getAudioTracks());
    } catch {
      // proceed with video if audio decode fails
    }
  }

  const combinedStream = new MediaStream(tracks);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : 'video/webm';

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 10_000_000,
    audioBitsPerSecond: 192_000,
  });

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
  });

  recorder.start(100);
  audioSrc?.start(0);
  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= durationSec) {
        renderScribeFrame(ctx, {
          width,
          height,
          currentTimeSec: durationSec,
          plan,
          image,
          penStyle,
          handwritingFont,
          mimicProfile,
          magnifyScale,
          sheetGrid,
          showStylusNib: false,
          cachedBackground: bgCanvas,
        });
        resolve();
        return;
      }
      renderScribeFrame(ctx, {
        width,
        height,
        currentTimeSec: elapsedSec,
        plan,
        image,
        penStyle,
        handwritingFont,
        mimicProfile,
        magnifyScale,
        sheetGrid,
        showStylusNib: true,
        cachedBackground: bgCanvas,
      });
      const etaSec = Math.max(1, Math.round(durationSec - elapsedSec));
      onProgress?.(
        Math.min(96, Math.round((elapsedSec / durationSec) * 95)),
        `Recording 1080p HD stream • ~${etaSec}s left`,
        etaSec
      );
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  try {
    audioSrc?.stop();
    await actx?.close();
  } catch {
    // ignore cleanup errors
  }

  recorder.stop();
  const blob = await donePromise;
  onProgress?.(100, 'Export complete!');

  return {
    blob,
    filename: `pw-scribe-lecture-1080p-${Date.now()}.webm`,
    codec: 'WebM VP9 + Opus (1080p)',
  };
}
