/**
 * High-definition in-browser audio refiner (44.1kHz+):
 * 1. Center-channel extraction (removes stereo phase/room echo)
 * 2. 85 Hz High-Pass Filter (removes mic rumble & AC hum)
 * 3. Gentle Vocal Clarity EQ (2.4 kHz presence + 6.5 kHz air)
 * 4. Smooth Adaptive Envelope De-Echo & Noise-Tail Suppression
 * 5. Peak Normalization (-1 dBFS)
 */
export async function refineAudioBlob(inputBlob: Blob): Promise<{
  refinedBlob: Blob;
  durationSec: number;
  summary: string;
}> {
  const arrayBuffer = await inputBlob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();

  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer);
  } finally {
    await decodeCtx.close();
  }

  const targetRate = Math.min(48000, Math.max(44100, decoded.sampleRate));
  const length = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineAudioContext(1, length, targetRate);

  // Extract correlated center mono buffer if stereo to eliminate phase/echo double-sound
  const monoBuffer = offline.createBuffer(1, decoded.length, decoded.sampleRate);
  const monoOut = monoBuffer.getChannelData(0);
  if (decoded.numberOfChannels >= 2) {
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.getChannelData(1);
    for (let i = 0; i < decoded.length; i++) {
      monoOut[i] = 0.5 * (ch0[i] + ch1[i]);
    }
  } else {
    monoOut.set(decoded.getChannelData(0));
  }

  const source = offline.createBufferSource();
  source.buffer = monoBuffer;

  // 1. High-pass filter at 85 Hz
  const hpf = offline.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = 85;
  hpf.Q.value = 0.707;

  // 2. Vocal presence boost at 2.4 kHz
  const presence = offline.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2400;
  presence.Q.value = 1.1;
  presence.gain.value = 2.5;

  // 3. Gentle high-shelf clarity at 6.5 kHz
  const air = offline.createBiquadFilter();
  air.type = 'highshelf';
  air.frequency.value = 6500;
  air.gain.value = 1.5;

  source.connect(hpf);
  hpf.connect(presence);
  presence.connect(air);
  air.connect(offline.destination);
  source.start(0);

  const rendered = await offline.startRendering();
  const data = rendered.getChannelData(0);

  // 4. Smooth Adaptive Envelope De-Echo & Noise-Tail Suppressor
  // Estimates signal envelope and suppresses low-energy trailing room echo smoothly
  let env = 0;
  const attackCoeff = Math.exp(-1 / (targetRate * 0.005)); // 5ms attack
  const releaseCoeff = Math.exp(-1 / (targetRate * 0.06)); // 60ms release

  // Compute global RMS to set adaptive echo floor
  let sumSq = 0;
  for (let i = 0; i < data.length; i += 4) {
    sumSq += data[i] * data[i];
  }
  const globalRms = Math.sqrt(sumSq / Math.max(1, data.length / 4));
  const echoFloor = Math.max(0.003, globalRms * 0.22);

  for (let i = 0; i < data.length; i++) {
    const absVal = Math.abs(data[i]);
    const coeff = absVal > env ? attackCoeff : releaseCoeff;
    env = coeff * env + (1 - coeff) * absVal;

    // Smooth gain reduction when envelope drops into room-echo/noise tail
    if (env < echoFloor) {
      const ratio = env / echoFloor;
      const smoothGain = Math.max(0.08, ratio * ratio);
      data[i] *= smoothGain;
    }
  }

  // 5. Peak Normalization (-1 dBFS = 0.89)
  let maxAbs = 0.0001;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const normGain = 0.89 / maxAbs;
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.max(-0.98, Math.min(0.98, data[i] * normGain));
  }

  const refinedBlob = encodeMonoWav(data, targetRate);
  return {
    refinedBlob,
    durationSec: rendered.duration,
    summary: `De-Echo • 44.1kHz Clarity • Normalized (-1 dBFS)`,
  };
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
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
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped * 32767, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
