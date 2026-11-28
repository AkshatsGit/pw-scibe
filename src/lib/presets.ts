import { AnnotationPlan } from '@/types/scribe';

export interface SamplePreset {
  id: string;
  title: string;
  subject: 'Physics' | 'Mathematics';
  durationSec: number;
  transcript: string;
  plan: AnnotationPlan;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'physics-kinematics',
    title: "Physics: Newton's 2nd Law (Block on Smooth Surface)",
    subject: 'Physics',
    durationSec: 14.5,
    transcript:
      'A block of mass 5 kg rests on a smooth horizontal surface. A horizontal force F = 20 N is applied to it. Find the acceleration of the block.',
    plan: {
      problem_transcription:
        'A block of mass 5 kg rests on a smooth horizontal surface. A horizontal force F = 20 N is applied. Find the acceleration of the block.',
      solved_steps_summary: [
        'Given: m = 5 kg, F = 20 N (smooth surface, friction = 0)',
        "Newton's 2nd Law: F = m × a",
        'a = F / m = 20 / 5 = 4 m/s²',
      ],
      whitespace_zones: [
        { id: 'solution_area', x: 0.06, y: 0.44, w: 0.88, h: 0.5 },
      ],
      annotations: [
        {
          id: 'evt_1',
          start_sec: 0.8,
          end_sec: 2.8,
          type: 'highlight_box',
          label: 'Highlight mass m = 5 kg',
          norm_bbox: [0.22, 0.125, 0.14, 0.055],
          color: '#FACC15',
          stroke_style: 'marker_sweep',
        },
        {
          id: 'evt_2',
          start_sec: 2.9,
          end_sec: 4.5,
          type: 'highlight_box',
          label: 'Highlight force F = 20 N',
          norm_bbox: [0.33, 0.185, 0.13, 0.055],
          color: '#38BDF8',
          stroke_style: 'marker_sweep',
        },
        {
          id: 'evt_3',
          start_sec: 4.7,
          end_sec: 7.4,
          type: 'handwrite_text',
          label: 'Write given quantities',
          text: 'Given:  m = 5 kg ,   F = 20 N',
          norm_pos: [0.08, 0.49],
          font_scale: 1.0,
          color: '#111827',
          is_heading: true,
        },
        {
          id: 'evt_4',
          start_sec: 7.6,
          end_sec: 10.6,
          type: 'handwrite_equation',
          label: "Apply Newton's 2nd Law",
          text: 'F = m * a   =>   a = F / m = 20 / 5 = 4 m/s^2',
          norm_pos: [0.08, 0.61],
          font_scale: 1.12,
          color: '#1D4ED8',
        },
        {
          id: 'evt_5',
          start_sec: 10.8,
          end_sec: 12.1,
          type: 'draw_arrow',
          label: 'Link diagram force to equation',
          from_norm: [0.76, 0.34],
          to_norm: [0.46, 0.57],
          color: '#DC2626',
        },
        {
          id: 'evt_6',
          start_sec: 12.3,
          end_sec: 14.0,
          type: 'answer_box',
          label: 'Box final answer',
          text: 'Final Answer:  a = 4 m/s^2',
          norm_bbox: [0.08, 0.72, 0.42, 0.095],
          color: '#16A34A',
        },
      ],
    },
  },
  {
    id: 'math-quadratic',
    title: 'Math: Quadratic Equation Roots (2x² - 7x + 3 = 0)',
    subject: 'Mathematics',
    durationSec: 14.5,
    transcript:
      'Solve the quadratic equation 2x squared minus 7x plus 3 equals 0 using the quadratic formula.',
    plan: {
      problem_transcription:
        'Find the roots of the quadratic equation 2x² - 7x + 3 = 0 using the quadratic formula.',
      solved_steps_summary: [
        'Compare with ax² + bx + c = 0: a = 2, b = -7, c = 3',
        'Discriminant D = b² - 4ac = 49 - 24 = 25',
        'x = (7 ± 5) / 4  =>  x = 3,  x = 1/2',
      ],
      whitespace_zones: [
        { id: 'solution_area', x: 0.06, y: 0.38, w: 0.88, h: 0.56 },
      ],
      annotations: [
        {
          id: 'evt_1',
          start_sec: 0.8,
          end_sec: 2.7,
          type: 'highlight_box',
          label: 'Highlight quadratic equation',
          norm_bbox: [0.41, 0.13, 0.23, 0.06],
          color: '#FACC15',
          stroke_style: 'marker_sweep',
        },
        {
          id: 'evt_2',
          start_sec: 3.0,
          end_sec: 5.5,
          type: 'handwrite_text',
          label: 'Identify coefficients',
          text: 'Here:  a = 2 ,  b = -7 ,  c = 3',
          norm_pos: [0.08, 0.43],
          font_scale: 1.0,
          color: '#111827',
          is_heading: true,
        },
        {
          id: 'evt_3',
          start_sec: 5.7,
          end_sec: 8.6,
          type: 'handwrite_equation',
          label: 'Compute discriminant',
          text: 'D = b^2 - 4ac = (-7)^2 - 4(2)(3) = 49 - 24 = 25',
          norm_pos: [0.08, 0.54],
          font_scale: 1.05,
          color: '#1D4ED8',
        },
        {
          id: 'evt_4',
          start_sec: 8.8,
          end_sec: 11.7,
          type: 'handwrite_equation',
          label: 'Apply quadratic formula',
          text: 'x = (7 +/- 5) / 4   =>   x = 3  or  x = 0.5',
          norm_pos: [0.08, 0.65],
          font_scale: 1.08,
          color: '#1D4ED8',
        },
        {
          id: 'evt_5',
          start_sec: 12.0,
          end_sec: 14.0,
          type: 'answer_box',
          label: 'Box final roots',
          text: 'Roots:  x = 3 ,  1/2',
          norm_bbox: [0.08, 0.76, 0.36, 0.095],
          color: '#16A34A',
        },
      ],
    },
  },
];

/**
 * Generates a crisp 1600x900 PNG data URL of the sample question with printed text,
 * diagram (for physics), and clean whitespace below.
 */
export function generatePresetQuestionImage(presetId: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Pure white exam paper sheet
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 1600, 900);

  // Subtle PW header tag
  ctx.fillStyle = '#5A4BDA';
  ctx.fillRect(80, 54, 140, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px Inter, system-ui, sans-serif';
  ctx.fillText('PW PRACTICE', 96, 75);

  ctx.fillStyle = '#6B7280';
  ctx.font = '600 16px Inter, system-ui, sans-serif';
  ctx.fillText(
    presetId === 'physics-kinematics' ? 'JEE / NEET • LAWS OF MOTION' : 'JEE / BOARDS • QUADRATIC EQUATIONS',
    238,
    75
  );

  ctx.fillStyle = '#111827';

  if (presetId === 'physics-kinematics') {
    ctx.font = '600 30px Georgia, "Times New Roman", serif';
    ctx.fillText('Q1.  A block of mass  5 kg  rests on a smooth horizontal surface.', 80, 145);
    ctx.fillText('       A horizontal force  F = 20 N  is applied to the block.', 80, 198);
    ctx.fillText('       Find the acceleration of the block.', 80, 251);

    // Draw clean physics diagram on the right
    const dx = 1040;
    const dy = 275;
    // Surface line
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(dx - 80, dy);
    ctx.lineTo(dx + 340, dy);
    ctx.stroke();

    // Hatching under smooth surface
    ctx.lineWidth = 1.5;
    for (let hx = dx - 70; hx <= dx + 330; hx += 20) {
      ctx.beginPath();
      ctx.moveTo(hx, dy);
      ctx.lineTo(hx - 10, dy + 12);
      ctx.stroke();
    }

    // 5 kg block
    ctx.fillStyle = '#F3F4F6';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.fillRect(dx + 20, dy - 95, 130, 95);
    ctx.strokeRect(dx + 20, dy - 95, 130, 95);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 26px Inter, system-ui, sans-serif';
    ctx.fillText('5 kg', dx + 56, dy - 40);

    // Applied force arrow F = 20 N
    ctx.strokeStyle = '#1D4ED8';
    ctx.fillStyle = '#1D4ED8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(dx + 152, dy - 48);
    ctx.lineTo(dx + 285, dy - 48);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(dx + 285, dy - 48);
    ctx.lineTo(dx + 266, dy - 58);
    ctx.lineTo(dx + 266, dy - 38);
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 24px Inter, system-ui, sans-serif';
    ctx.fillText('F = 20 N', dx + 175, dy - 66);
  } else {
    ctx.font = '600 32px Georgia, "Times New Roman", serif';
    ctx.fillText('Q1.  Find the roots of the quadratic equation   2x² - 7x + 3 = 0', 80, 152);
    ctx.fillText('       using the quadratic formula.', 80, 208);
  }

  // Subtle divider line separating question from solution workspace
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(80, 345);
  ctx.lineTo(1520, 345);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

/**
 * Generates a real playable WAV Blob (14.5 seconds, 22050 Hz mono) with
 * gentle pedagogical cadence tone-pulses aligned to the annotation timestamps
 * so the audio player, waveform visualizer, and 1080p MP4 muxer work offline.
 */
export function generatePresetAudioWav(preset: SamplePreset): Blob {
  const sampleRate = 22050;
  const numSamples = Math.floor(preset.durationSec * sampleRate);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const events = preset.plan.annotations;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // Synthesize soft voice-cadence harmonic pulses during each annotation window
    for (let eIdx = 0; eIdx < events.length; eIdx++) {
      const ev = events[eIdx];
      if (t >= ev.start_sec && t <= ev.end_sec) {
        const localT = t - ev.start_sec;
        const dur = Math.max(0.1, ev.end_sec - ev.start_sec);
        const env =
          Math.sin((Math.PI * localT) / dur) *
          (0.65 + 0.35 * Math.sin(2 * Math.PI * 3.2 * localT));
        const baseFreq = 190 + (eIdx % 4) * 32;
        sample =
          env *
          0.16 *
          (0.6 * Math.sin(2 * Math.PI * baseFreq * t) +
            0.25 * Math.sin(2 * Math.PI * baseFreq * 2 * t) +
            0.15 * Math.sin(2 * Math.PI * baseFreq * 3 * t));
        break;
      }
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, clamped * 32767, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

