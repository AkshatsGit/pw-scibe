import {
  AnnotationEvent,
  AnnotationPlan,
  HandwritingFont,
  HandwritingProfile,
  PenPointerId,
  PenStyle,
  SheetGrid,
} from '@/types/scribe';
import { getGlyph } from './hersheyGlyphs';

export interface RenderOptions {
  width: number;
  height: number;
  currentTimeSec: number;
  plan: AnnotationPlan | null;
  image: HTMLImageElement | HTMLCanvasElement | null;
  penStyle: PenStyle;
  penPointer?: PenPointerId;
  handwritingFont?: HandwritingFont;
  mimicProfile?: HandwritingProfile | null;
  magnifyScale?: number;
  customPenImage?: HTMLImageElement | null;
  sheetGrid: SheetGrid;
  showStylusNib?: boolean;
  selectedClipId?: string | null;
  cachedBackground?: HTMLCanvasElement | null;
}

// Deterministic pseudo-noise for organic nib micro-jitter
function microJitter(seed: number, amplitude: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return ((s - Math.floor(s)) - 0.5) * 2 * amplitude;
}

/**
 * Natural steady-cadence writing pace: gentle 8% ease-in, steady linear stroke
 * rate matching spoken voice cadence, gentle 8% ease-out.
 */
function naturalWritingPace(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.08) return 0.5 * (c / 0.08) * c * 1.15;
  if (c > 0.92) {
    const rem = (1 - c) / 0.08;
    return 1 - 0.5 * rem * (1 - c) * 1.15;
  }
  return c;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

/**
 * Renders the full PW-Scribe Smartboard frame at `currentTimeSec` onto `ctx`.
 * Shared by both the 60fps interactive Studio Canvas and the 1080p MP4 Exporter.
 */
export function renderScribeFrame(
  ctx: CanvasRenderingContext2D,
  opts: RenderOptions
): void {
  const {
    width,
    height,
    currentTimeSec,
    plan,
    image,
    penStyle,
    penPointer = 'pw-stylus',
    handwritingFont = 'kalam',
    mimicProfile = null,
    magnifyScale = 1.18,
    customPenImage = null,
    sheetGrid,
    showStylusNib = true,
    selectedClipId = null,
    cachedBackground = null,
  } = opts;

  ctx.save();
  let imgDrawRect = { x: 0, y: 0, w: width, h: height };

  if (cachedBackground) {
    ctx.drawImage(cachedBackground, 0, 0, width, height);
    if (image) {
      const imgW = image instanceof HTMLImageElement ? image.naturalWidth || image.width : image.width;
      const imgH = image instanceof HTMLImageElement ? image.naturalHeight || image.height : image.height;
      if (imgW > 0 && imgH > 0) {
        const scale = Math.min(width / imgW, height / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        imgDrawRect = { x: (width - drawW) / 2, y: (height - drawH) / 2, w: drawW, h: drawH };
      }
    }
  } else {
    // 1. Crisp Pure White sheet
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    // 2. Optional subtle ruled or dot grid (#F4F4F6)
    if (sheetGrid === 'ruled') {
      ctx.strokeStyle = '#F0F1F5';
      ctx.lineWidth = Math.max(1, width * 0.001);
      const stepY = height * 0.055;
      for (let y = stepY; y < height; y += stepY) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    } else if (sheetGrid === 'dots') {
      ctx.fillStyle = '#E5E7EB';
      const step = width * 0.025;
      const r = Math.max(1, width * 0.0012);
      for (let y = step; y < height; y += step) {
        for (let x = step; x < width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 3. Draw static question image fitted to canvas
    if (image) {
      const imgW = image instanceof HTMLImageElement ? image.naturalWidth || image.width : image.width;
      const imgH = image instanceof HTMLImageElement ? image.naturalHeight || image.height : image.height;
      if (imgW > 0 && imgH > 0) {
        const scale = Math.min(width / imgW, height / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        const offsetX = (width - drawW) / 2;
        const offsetY = (height - drawH) / 2;
        imgDrawRect = { x: offsetX, y: offsetY, w: drawW, h: drawH };
        ctx.drawImage(image, offsetX, offsetY, drawW, drawH);
      }
    }
  }

  if (!plan || !plan.annotations) {
    ctx.restore();
    return;
  }

  let activeNib: { x: number; y: number; color: string } | null = null;
  let stepBadgeIndex = 0;
  const occupiedLines: Array<{ y: number; x0: number; x1: number; h: number }> = [];

  // 4. Render time-synced annotations
  for (let i = 0; i < plan.annotations.length; i++) {
    const ev = plan.annotations[i];
    if (
      !ev.transient &&
      (ev.is_heading || ev.type === 'handwrite_text' || ev.type === 'handwrite_equation')
    ) {
      stepBadgeIndex++;
    }

    if (currentTimeSec < ev.start_sec) continue;

    const duration = Math.max(0.15, ev.end_sec - ev.start_sec);
    const rawProgress = Math.min(1, (currentTimeSec - ev.start_sec) / duration);
    const isActive = rawProgress < 1;

    // Transient scratchpad notes AND non-persistent highlights/circles fade out cleanly after end_sec
    const shouldAutoErase =
      ev.transient === true ||
      ((ev.type === 'highlight_box' || ev.type === 'circle_term') &&
        !ev.persistent &&
        !ev.is_correct);

    let fadeAlpha = 1;
    // Smooth fade-in over first 0.12s for highlights & circles
    if (
      (ev.type === 'highlight_box' || ev.type === 'circle_term') &&
      currentTimeSec - ev.start_sec < 0.12
    ) {
      fadeAlpha = Math.max(0.15, (currentTimeSec - ev.start_sec) / 0.12);
    }
    if (shouldAutoErase && currentTimeSec > ev.end_sec) {
      const elapsedAfter = currentTimeSec - ev.end_sec;
      if (elapsedAfter >= 0.3) continue; // completely erased
      fadeAlpha = Math.max(0, 1 - elapsedAfter / 0.3);
    }

    ctx.save();
    if (fadeAlpha < 1) {
      ctx.globalAlpha = fadeAlpha;
    }

    switch (ev.type) {
      case 'highlight_box': {
        const progress = easeOutCubic(rawProgress);
        const tip = drawHighlighterSweep(ctx, ev, width, height, progress);
        if (isActive && tip) activeNib = { ...tip, color: ev.color };
        break;
      }
      case 'circle_term': {
        const progress = naturalWritingPace(rawProgress);
        const tip = drawCircleTerm(ctx, ev, width, height, progress, penStyle);
        if (isActive && tip) activeNib = { ...tip, color: ev.color };
        break;
      }
      case 'magnify_option': {
        if (isActive || ev.is_correct) {
          drawMagnifiedOption(
            ctx,
            ev,
            image,
            imgDrawRect,
            width,
            height,
            easeOutCubic(Math.min(1, rawProgress * 3)),
            magnifyScale
          );
        }
        break;
      }
      case 'handwrite_text':
      case 'handwrite_equation': {
        const progress = naturalWritingPace(rawProgress);
        const tip = drawHandwrittenLine(
          ctx,
          ev,
          width,
          height,
          progress,
          penStyle,
          handwritingFont,
          ev.is_heading && !ev.transient ? stepBadgeIndex : undefined,
          ev.transient || ev.manualLayout ? undefined : occupiedLines,
          mimicProfile
        );
        if (isActive && tip) activeNib = { ...tip, color: ev.color };
        break;
      }
      case 'draw_arrow': {
        const progress = naturalWritingPace(rawProgress);
        const tip = drawBezierArrow(ctx, ev, width, height, progress, penStyle);
        if (isActive && tip) activeNib = { ...tip, color: ev.color };
        break;
      }
      case 'answer_box': {
        const progress = naturalWritingPace(rawProgress);
        const tip = drawAnswerBox(
          ctx,
          ev,
          width,
          height,
          progress,
          penStyle,
          handwritingFont,
          occupiedLines,
          mimicProfile
        );
        if (isActive && tip) activeNib = { ...tip, color: ev.color };
        break;
      }
    }

    ctx.restore();
  }

  // 5. Realistic Pen Pointer at active drawing coordinate
  if (showStylusNib && activeNib) {
    drawStylusPenPointer(
      ctx,
      activeNib.x,
      activeNib.y,
      activeNib.color,
      width,
      penPointer,
      customPenImage
    );
  }

  // 6. Interactive Editor Selection Box + Resize Handle (never rendered in MP4 export)
  if (selectedClipId) {
    const selEv = plan.annotations.find((a) => a.id === selectedClipId);
    if (selEv) {
      drawSelectionOverlay(ctx, selEv, width, height);
    }
  }

  ctx.restore();
}

function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  width: number,
  height: number
) {
  let x = 0.08 * width;
  let y = 0.5 * height;
  let w = 0.35 * width;
  let h = 0.08 * height;

  if (ev.norm_bbox) {
    x = ev.norm_bbox[0] * width;
    y = ev.norm_bbox[1] * height;
    w = ev.norm_bbox[2] * width;
    h = ev.norm_bbox[3] * height;
  } else if (ev.norm_pos) {
    x = ev.norm_pos[0] * width;
    y = ev.norm_pos[1] * height;
    w = Math.max(140, (ev.text?.length || 10) * height * 0.02);
    h = height * 0.065;
  } else if (ev.from_norm && ev.to_norm) {
    x = Math.min(ev.from_norm[0], ev.to_norm[0]) * width;
    y = Math.min(ev.from_norm[1], ev.to_norm[1]) * height;
    w = Math.max(30, Math.abs(ev.to_norm[0] - ev.from_norm[0]) * width);
    h = Math.max(30, Math.abs(ev.to_norm[1] - ev.from_norm[1]) * height);
  }

  ctx.save();
  ctx.strokeStyle = '#5A4BDA';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(x - 4, y - 4, w + 8, h + 8);

  // Drag-to-resize corner handle (bottom-right)
  ctx.setLineDash([]);
  ctx.fillStyle = '#5A4BDA';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.5;
  ctx.fillRect(x + w - 2, y + h - 2, 12, 12);
  ctx.strokeRect(x + w - 2, y + h - 2, 12, 12);
  ctx.restore();
}

function drawMagnifiedOption(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  image: HTMLImageElement | HTMLCanvasElement | null,
  imgRect: { x: number; y: number; w: number; h: number },
  canvasW: number,
  canvasH: number,
  popProgress: number,
  magnifyScale = 1.18
) {
  const bbox = ev.norm_bbox ?? [0.1, 0.3, 0.35, 0.08];
  const bx = bbox[0] * canvasW;
  const by = bbox[1] * canvasH;
  const bw = bbox[2] * canvasW;
  const bh = bbox[3] * canvasH;

  const extra = Math.max(0, magnifyScale - 1);
  const zoom = ev.is_correct
    ? 1 + (extra + 0.04) * popProgress
    : 1 + extra * popProgress;
  const dw = bw * zoom;
  const dh = bh * zoom;
  // Keep left edge inside canvas without clipping text
  const dx = Math.max(12, Math.min(canvasW - dw - 12, bx - (dw - bw) * 0.25));
  const dy = Math.max(10, Math.min(canvasH - dh - 10, by - (dh - bh) / 2));

  ctx.save();
  ctx.shadowColor = ev.is_correct ? 'rgba(22, 163, 74, 0.42)' : 'rgba(90, 75, 218, 0.32)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;

  // Elevated card background
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(dx - 4, dy - 4, dw + 8, dh + 8, 10);
  ctx.fill();

  // Draw magnified crop from the source image
  if (image) {
    const imgW = image instanceof HTMLImageElement ? image.naturalWidth || image.width : image.width;
    const imgH = image instanceof HTMLImageElement ? image.naturalHeight || image.height : image.height;
    const sx = Math.max(0, ((bx - imgRect.x) / Math.max(1, imgRect.w)) * imgW);
    const sy = Math.max(0, ((by - imgRect.y) / Math.max(1, imgRect.h)) * imgH);
    const sw = Math.min(imgW - sx, (bw / Math.max(1, imgRect.w)) * imgW);
    const sh = Math.min(imgH - sy, (bh / Math.max(1, imgRect.h)) * imgH);
    if (sw > 2 && sh > 2) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(dx, dy, dw, dh, 8);
      ctx.clip();
      ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.restore();
    }
  }

  // Green highlight overlay & checkmark for the right option
  ctx.shadowColor = 'transparent';
  if (ev.is_correct) {
    ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
    ctx.beginPath();
    ctx.roundRect(dx - 4, dy - 4, dw + 8, dh + 8, 10);
    ctx.fill();

    ctx.strokeStyle = '#16A34A';
    ctx.lineWidth = Math.max(2.5, canvasW * 0.0028);
    ctx.stroke();

    // Checkmark badge on top-right
    const br = Math.max(11, dh * 0.22);
    const cx = dx + dw + 2;
    const cy = dy - 2;
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.arc(cx, cy, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - br * 0.42, cy);
    ctx.lineTo(cx - br * 0.1, cy + br * 0.34);
    ctx.lineTo(cx + br * 0.44, cy - br * 0.34);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#5A4BDA';
    ctx.lineWidth = Math.max(2, canvasW * 0.002);
    ctx.beginPath();
    ctx.roundRect(dx - 4, dy - 4, dw + 8, dh + 8, 10);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStylusPenPointer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  inkColor: string,
  canvasWidth: number,
  penPointer: PenPointerId,
  customPenImage: HTMLImageElement | null
) {
  ctx.save();
  const scale = Math.max(0.75, canvasWidth / 1280);

  // Subtle glowing ink contact point
  const glow = ctx.createRadialGradient(x, y, 1, x, y, 16 * scale);
  glow.addColorStop(0, 'rgba(90, 75, 218, 0.55)');
  glow.addColorStop(0.55, 'rgba(90, 75, 218, 0.16)');
  glow.addColorStop(1, 'rgba(90, 75, 218, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 16 * scale, 0, Math.PI * 2);
  ctx.fill();

  if (penPointer === 'custom' && customPenImage) {
    const penSize = 72 * scale;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 8;
    // Anchor bottom-left tip of custom pen icon at (x, y)
    ctx.drawImage(customPenImage, x, y - penSize, penSize, penSize);
    ctx.restore();
    ctx.restore();
    return;
  }

  ctx.translate(x, y);
  ctx.rotate(-Math.PI * 0.24);
  ctx.scale(scale, scale);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;

  if (penPointer === 'apple-pencil') {
    ctx.fillStyle = '#E4E4E7';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(5, -13);
    ctx.lineTo(-5, -13);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FAFAFA';
    ctx.beginPath();
    ctx.roundRect(-5.5, -96, 11, 83, 4);
    ctx.fill();
    ctx.strokeStyle = '#D4D4D8';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#A1A1AA';
    ctx.fillRect(-5.5, -82, 11, 3);
  } else if (penPointer === 'fountain-nib') {
    // Classic Gold & Black Fountain Pen
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(6, -16);
    ctx.lineTo(-6, -16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(-6, -21, 12, 5);

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(-7, -96, 14, 75, 5);
    ctx.fill();
  } else if (penPointer === 'highlighter') {
    // Chisel Marker
    ctx.fillStyle = inkColor || '#FACC15';
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(5, -3);
    ctx.lineTo(6, -14);
    ctx.lineTo(-6, -14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#27272A';
    ctx.beginPath();
    ctx.roundRect(-8, -90, 16, 76, 4);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = inkColor || '#FACC15';
    ctx.fillRect(-8, -45, 16, 16);
  } else {
    // Default PW Stylus
    ctx.fillStyle = inkColor || '#5A4BDA';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(5, -12);
    ctx.lineTo(-5, -12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#D4D4D8';
    ctx.fillRect(-5.5, -20, 11, 8);

    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.roundRect(-6.5, -96, 13, 76, 4);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#5A4BDA';
    ctx.fillRect(-6.5, -42, 13, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-6.5, -84, 13, 3);
  }

  ctx.restore();
}

function drawHighlighterSweep(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  width: number,
  height: number,
  progress: number
): { x: number; y: number } | null {
  const bbox = ev.norm_bbox ?? [0.1, 0.1, 0.2, 0.05];
  const x = bbox[0] * width;
  const y = bbox[1] * height;
  const w = bbox[2] * width * progress;
  const h = bbox[3] * height;

  ctx.save();
  const isCyan = ev.color.toLowerCase().includes('38bdf8') || ev.color.toLowerCase().includes('06b6d4');
  ctx.fillStyle = isCyan ? 'rgba(56, 189, 248, 0.34)' : 'rgba(250, 204, 21, 0.40)';
  ctx.beginPath();
  const radius = Math.min(8, h * 0.25);
  ctx.roundRect(x, y, Math.max(2, w), h, radius);
  ctx.fill();

  // Subtle marker edge stroke
  ctx.strokeStyle = isCyan ? 'rgba(14, 165, 233, 0.35)' : 'rgba(234, 179, 8, 0.38)';
  ctx.lineWidth = Math.max(1, width * 0.001);
  ctx.stroke();
  ctx.restore();

  return { x: x + w, y: y + h * 0.5 };
}

function drawCircleTerm(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  width: number,
  height: number,
  progress: number,
  penStyle: PenStyle
): { x: number; y: number } | null {
  const bbox = ev.norm_bbox ?? [0.15, 0.15, 0.12, 0.06];
  const cx = (bbox[0] + bbox[2] / 2) * width;
  const cy = (bbox[1] + bbox[3] / 2) * height;
  const rx = (bbox[2] * width) / 2 + width * 0.008;
  const ry = (bbox[3] * height) / 2 + height * 0.008;

  const steps = Math.max(2, Math.floor(42 * progress));
  ctx.save();
  ctx.strokeStyle = ev.color || '#DC2626';
  ctx.lineWidth = getPenWidth(width, penStyle) * 1.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  let lastX = cx;
  let lastY = cy;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / 42) * Math.PI * 2.12 - Math.PI * 0.5;
    const jitter = microJitter(i * 1.7, width * 0.0014);
    const px = cx + Math.cos(angle) * rx + jitter;
    const py = cy + Math.sin(angle) * ry + jitter * 0.6;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
    lastX = px;
    lastY = py;
  }
  ctx.stroke();
  ctx.restore();
  return { x: lastX, y: lastY };
}

function drawHandwrittenLine(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  width: number,
  height: number,
  progress: number,
  penStyle: PenStyle,
  handwritingFont: HandwritingFont,
  badgeNum?: number,
  occupiedLines?: Array<{ y: number; x0: number; x1: number; h: number }>,
  mimicProfile?: HandwritingProfile | null
): { x: number; y: number } | null {
  const text = ev.text ?? '';
  if (!text) return null;

  const pos = ev.norm_pos ?? [0.08, 0.5];
  const startX = pos[0] * width;
  let startY = pos[1] * height;
  const fontScale = ev.font_scale ?? 1.0;
  let fontSize = Math.max(16, height * 0.036 * fontScale);

  // Auto-fit horizontal width so text never clips or looks cramped
  const maxAllowedW = Math.max(160, width * 0.92 - startX);
  const measuredW = measureMathSegmentsWidth(parseMathSegments(text), fontSize);
  if (measuredW > maxAllowedW) {
    fontSize = Math.max(14, fontSize * (maxAllowedW / measuredW));
  }
  const finalW = Math.min(maxAllowedW, measuredW);

  // Anti-congestion vertical spacing for persistent lines
  if (occupiedLines) {
    for (const prev of occupiedLines) {
      const horizOverlap = startX < prev.x1 + 20 && startX + finalW > prev.x0 - 20;
      if (horizOverlap && Math.abs(startY - prev.y) < prev.h * 1.48) {
        startY = prev.y + prev.h * 1.52;
      }
    }
    startY = Math.min(height - fontSize * 1.6, startY);
    occupiedLines.push({ y: startY, x0: startX, x1: startX + finalW, h: fontSize });
  }

  // Modern Scratchpad pill frame for transient "what if" side notes
  if (ev.transient && progress > 0.02) {
    ctx.save();
    const padX = 14;
    const padY = 10;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.roundRect(
      startX - padX,
      startY - padY,
      finalW + padX * 2,
      fontSize * 1.25 + padY * 2,
      10
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Optional PW Step Badge
  if (badgeNum !== undefined && progress > 0.02) {
    ctx.save();
    const badgeR = fontSize * 0.36;
    const bx = startX - badgeR * 1.85;
    const by = startY + fontSize * 0.48;
    ctx.fillStyle = '#5A4BDA';
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${Math.round(fontSize * 0.45)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(badgeNum), bx, by + 0.5);
    ctx.restore();
  }

  return drawHersheyTextProgressive(
    ctx,
    text,
    startX,
    startY,
    fontSize,
    ev.color || '#111827',
    progress,
    width,
    penStyle,
    handwritingFont,
    mimicProfile
  );
}

type MathSegment =
  | { kind: 'char'; ch: string; isSup?: boolean }
  | { kind: 'sqrt'; inner: string; digitsFirst?: boolean };

/**
 * Parses traditional math notation:
 * - `sqrt(...)` or `√(...)` -> draws radical symbol + bar FIRST, then digits underneath
 * - `post_sqrt(...)` -> writes digits FIRST, then draws radical symbol + bar around them
 * - `^2`, `^(2)`, `²`, `³` -> crisp raised superscript
 */
function parseMathSegments(rawText: string): MathSegment[] {
  const text = rawText.replace(/²/g, '^2').replace(/³/g, '^3');
  const out: MathSegment[] = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest.startsWith('post_sqrt(') || rest.startsWith('sqrt(') || rest.startsWith('√(')) {
      const isPost = rest.startsWith('post_sqrt(');
      const prefixLen = isPost ? 10 : rest.startsWith('sqrt(') ? 5 : 2;
      let depth = 1;
      let j = i + prefixLen;
      while (j < text.length && depth > 0) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')') depth--;
        j++;
      }
      const inner = text.slice(i + prefixLen, depth === 0 ? j - 1 : j);
      out.push({ kind: 'sqrt', inner, digitsFirst: isPost });
      i = j;
      continue;
    }

    if (text[i] === '^' && i + 1 < text.length) {
      i++;
      if (text[i] === '(') {
        i++;
        while (i < text.length && text[i] !== ')') {
          out.push({ kind: 'char', ch: text[i], isSup: true });
          i++;
        }
        if (text[i] === ')') i++;
      } else {
        while (i < text.length && /[a-zA-Z0-9+-]/.test(text[i])) {
          out.push({ kind: 'char', ch: text[i], isSup: true });
          i++;
        }
      }
      continue;
    }

    out.push({ kind: 'char', ch: text[i] });
    i++;
  }
  return out;
}

function countMathSegs(segments: MathSegment[]): number {
  let count = 0;
  for (const seg of segments) {
    if (seg.kind === 'sqrt') {
      count += 4; // 4 polyline segments in radical check + vinculum bar
      count += countMathSegs(parseMathSegments(seg.inner));
    } else {
      const g = getGlyph(seg.ch);
      for (const stroke of g.strokes) {
        count += Math.max(1, stroke.length - 1);
      }
    }
  }
  return count;
}

function measureMathSegmentsWidth(segments: MathSegment[], fontSize: number): number {
  let w = 0;
  for (const seg of segments) {
    if (seg.kind === 'sqrt') {
      const innerW = measureMathSegmentsWidth(parseMathSegments(seg.inner), fontSize * 0.92);
      w += fontSize * 0.45 + innerW + fontSize * 0.14;
    } else {
      const scale = seg.isSup ? 0.62 : 1.0;
      w += getGlyph(seg.ch).width * fontSize * scale;
    }
  }
  return w;
}

function resolveFontFamily(
  handwritingFont: HandwritingFont,
  mimicProfile?: HandwritingProfile | null
): string {
  const effectiveFont =
    handwritingFont === 'mimic' ? mimicProfile?.baseFont ?? 'kalam' : handwritingFont;

  if (typeof document !== 'undefined') {
    const cs = getComputedStyle(document.body);
    if (effectiveFont === 'caveat') {
      const v = cs.getPropertyValue('--font-caveat').trim();
      return v ? `${v}, cursive` : '"Caveat", cursive';
    }
    if (effectiveFont === 'kalam') {
      const v = cs.getPropertyValue('--font-kalam').trim();
      return v ? `${v}, cursive` : '"Kalam", cursive';
    }
    if (effectiveFont === 'patrick') {
      const v = cs.getPropertyValue('--font-patrick').trim();
      return v ? `${v}, cursive` : '"Patrick Hand", cursive';
    }
  }

  switch (effectiveFont) {
    case 'caveat':
      return '"Caveat", cursive';
    case 'kalam':
      return '"Kalam", cursive';
    case 'patrick':
      return '"Patrick Hand", cursive';
    case 'sans':
      return 'Inter, system-ui, sans-serif';
    default:
      return '';
  }
}

function drawHersheyTextProgressive(
  ctx: CanvasRenderingContext2D,
  text: string,
  startX: number,
  startY: number,
  fontSize: number,
  color: string,
  progress: number,
  canvasWidth: number,
  penStyle: PenStyle,
  handwritingFont: HandwritingFont = 'hershey',
  mimicProfile?: HandwritingProfile | null
): { x: number; y: number } | null {
  const segments = parseMathSegments(text);

  // If user chose a modern Google/System handwriting font or 5-Page Mimic profile
  const cssFamily = resolveFontFamily(handwritingFont, mimicProfile);
  if (cssFamily) {
    return drawStyledFontProgressive(
      ctx,
      segments,
      startX,
      startY,
      fontSize,
      color,
      progress,
      canvasWidth,
      cssFamily,
      handwritingFont === 'mimic' ? mimicProfile : null
    );
  }

  const totalSegs = countMathSegs(segments);
  if (totalSegs === 0) return { x: startX, y: startY };

  const targetSegs = progress >= 0.995 ? totalSegs + 1 : totalSegs * progress;
  const state = { drawnSegs: 0, nibPos: { x: startX, y: startY } };

  const baseWidth = getPenWidth(canvasWidth, penStyle);
  const jitterAmp =
    penStyle === 'chalk' ? canvasWidth * 0.0012 : canvasWidth * 0.00022;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (penStyle === 'chalk') {
    ctx.globalAlpha = 0.9;
  }

  drawMathSegmentsRecursive(
    ctx,
    segments,
    startX,
    startY,
    fontSize,
    baseWidth,
    jitterAmp,
    penStyle,
    targetSegs,
    state
  );

  ctx.restore();
  return state.nibPos;
}

function measureStyledSegments(
  ctx: CanvasRenderingContext2D,
  segments: MathSegment[],
  fontSize: number,
  cssFamily: string
): number {
  let w = 0;
  for (const seg of segments) {
    if (seg.kind === 'sqrt') {
      const innerW = measureStyledSegments(
        ctx,
        parseMathSegments(seg.inner),
        fontSize * 0.92,
        cssFamily
      );
      w += fontSize * 0.45 + innerW + fontSize * 0.14;
    } else {
      const s = seg.isSup ? 0.64 : 1.0;
      ctx.font = `600 ${Math.round(fontSize * s)}px ${cssFamily}`;
      w += ctx.measureText(seg.ch).width;
    }
  }
  return w;
}

function drawStyledFontProgressive(
  ctx: CanvasRenderingContext2D,
  segments: MathSegment[],
  startX: number,
  startY: number,
  fontSize: number,
  color: string,
  progress: number,
  canvasWidth: number,
  cssFamily: string,
  mimicProfile?: HandwritingProfile | null
): { x: number; y: number } {
  const spacingMult = mimicProfile?.letterSpacing ?? 1.0;
  const slantRad = ((mimicProfile?.slantDeg ?? 1.5) * Math.PI) / 180;
  const skewX = -Math.tan(slantRad);
  const weightVal = mimicProfile && mimicProfile.strokeWeight >= 1.15 ? 700 : 600;

  const totalUnits = segments.reduce(
    (acc, s) => acc + (s.kind === 'sqrt' ? Math.max(4, s.inner.length + 3) : 1),
    0
  );
  const targetUnit = totalUnits * Math.min(1, progress);
  let usedUnits = 0;
  let nibPos: { x: number; y: number } = { x: startX, y: startY + fontSize * 0.6 };

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.textBaseline = 'top';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawRadicalProgressive = (
    cx: number,
    y0: number,
    fSize: number,
    radW: number,
    innerW: number,
    padR: number,
    radProg: number
  ) => {
    const topY = y0 - fSize * 0.04;
    const pts: [number, number][] = [
      [cx + radW * 0.05, y0 + fSize * 0.56],
      [cx + radW * 0.28, y0 + fSize * 0.52],
      [cx + radW * 0.52, y0 + fSize * 0.96],
      [cx + radW * 0.92, topY],
      [cx + radW + innerW + padR, topY],
    ];
    const segsCount = pts.length - 1;
    const targetS = segsCount * Math.max(0, Math.min(1, radProg));
    ctx.lineWidth = Math.max(2, canvasWidth * 0.0022 * (mimicProfile?.strokeWeight ?? 1));
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    let lastPt = pts[0];
    for (let k = 0; k < segsCount; k++) {
      if (k >= targetS) break;
      const p = Math.min(1, targetS - k);
      const nx = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * p;
      const ny = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * p;
      ctx.lineTo(nx, ny);
      lastPt = [nx, ny];
    }
    ctx.stroke();
    return { x: lastPt[0], y: lastPt[1] };
  };

  let charCounter = 0;
  const drawRec = (
    segs: MathSegment[],
    x0: number,
    y0: number,
    fSize: number,
    localBudget?: number
  ): { nextX: number; used: number } => {
    let cx = x0;
    let localUsed = 0;

    for (const seg of segs) {
      if (seg.kind === 'sqrt') {
        const innerSegs = parseMathSegments(seg.inner);
        const innerFont = fSize * 0.92;
        const innerW = measureStyledSegments(ctx, innerSegs, innerFont, cssFamily) * spacingMult;
        const radW = fSize * 0.42;
        const padR = fSize * 0.14;
        const segUnits = Math.max(4, seg.inner.length + 3);
        const rem = (localBudget !== undefined ? localBudget - localUsed : targetUnit - usedUnits);

        if (rem > 0) {
          const frac = Math.min(1, rem / segUnits);
          if (seg.digitsFirst) {
            // Digits first (0 -> 0.65), then radical + overbar (0.65 -> 1.0)
            const digitFrac = Math.min(1, frac / 0.65);
            const radFrac = Math.max(0, Math.min(1, (frac - 0.65) / 0.35));
            drawRec(
              innerSegs,
              cx + radW + fSize * 0.04,
              y0 + fSize * 0.08,
              innerFont,
              innerSegs.length * digitFrac
            );
            if (radFrac > 0) {
              const rTip = drawRadicalProgressive(cx, y0, fSize, radW, innerW, padR, radFrac);
              if (frac < 1) nibPos = rTip;
            }
          } else {
            // Under-root first (0 -> 0.38), then digits underneath (0.38 -> 1.0)
            const radFrac = Math.min(1, frac / 0.38);
            const digitFrac = Math.max(0, Math.min(1, (frac - 0.38) / 0.62));
            const rTip = drawRadicalProgressive(cx, y0, fSize, radW, innerW, padR, radFrac);
            if (frac <= 0.38) nibPos = rTip;
            if (digitFrac > 0) {
              drawRec(
                innerSegs,
                cx + radW + fSize * 0.04,
                y0 + fSize * 0.08,
                innerFont,
                innerSegs.length * digitFrac
              );
            }
          }
        }

        if (localBudget === undefined) usedUnits += segUnits;
        localUsed += segUnits;
        cx += radW + innerW + padR;
      } else {
        const s = seg.isSup ? 0.64 : 1.0;
        const gFont = fSize * s;
        const waveY = microJitter(charCounter * 7.3, fSize * 0.025);
        const gY = (seg.isSup ? y0 - fSize * 0.16 : y0) + waveY;
        ctx.font = `${weightVal} ${Math.round(gFont)}px ${cssFamily}`;
        const charW = ctx.measureText(seg.ch).width * spacingMult;
        const rem = localBudget !== undefined ? localBudget - localUsed : targetUnit - usedUnits;

        if (rem > 0) {
          const charProg = Math.min(1, rem);
          ctx.save();
          if (charProg < 1) {
            ctx.beginPath();
            ctx.rect(cx - 4, gY - fSize * 0.25, charW * charProg + 6, gFont * 1.6);
            ctx.clip();
          }
          ctx.translate(cx, gY);
          if (Math.abs(skewX) > 0.005) {
            ctx.transform(1, 0, skewX, 1, 0, 0);
          }
          ctx.fillText(seg.ch, 0, 0);
          ctx.restore();

          if (charProg < 1) {
            // CSS font: use smooth wave-based nib path that follows the actual
            // font's character shape (up-down strokes simulated via sinusoidal
            // vertical interpolation over the character's advance width).
            // This avoids the old bug of using Hershey vector glyph data
            // (which does not match CSS-rendered glyphs like Kalam/Caveat/Patrick).
            const nibPhase = charProg * Math.PI * 1.9 + charCounter * 0.45;
            nibPos = {
              x: cx + charW * charProg,
              y: gY + gFont * (0.52 + 0.28 * Math.sin(nibPhase)),
            };
          } else {
            nibPos = { x: cx + charW, y: gY + gFont * 0.65 };
          }
        }

        if (localBudget === undefined) usedUnits += 1;
        localUsed += 1;
        cx += charW;
        charCounter++;
      }
    }
    return { nextX: cx, used: localUsed };
  };

  drawRec(segments, startX, startY, fontSize);
  ctx.restore();
  return nibPos;
}

function drawMathSegmentsRecursive(
  ctx: CanvasRenderingContext2D,
  segments: MathSegment[],
  startX: number,
  startY: number,
  fontSize: number,
  baseWidth: number,
  jitterAmp: number,
  penStyle: PenStyle,
  targetSegs: number,
  state: { drawnSegs: number; nibPos: { x: number; y: number } }
): number {
  let cursorX = startX;

  for (let cIdx = 0; cIdx < segments.length; cIdx++) {
    const seg = segments[cIdx];

    if (seg.kind === 'sqrt') {
      const innerSegments = parseMathSegments(seg.inner);
      const innerFont = fontSize * 0.92;
      const innerW = measureMathSegmentsWidth(innerSegments, innerFont);
      const radW = fontSize * 0.42;
      const padRight = fontSize * 0.14;
      const topY = startY - fontSize * 0.04;

      // Traditional radical strokes: tick -> valley -> apex -> vinculum overbar
      const radStrokes: [number, number][][] = [
        [
          [cursorX + radW * 0.05, startY + fontSize * 0.56],
          [cursorX + radW * 0.28, startY + fontSize * 0.52],
          [cursorX + radW * 0.52, startY + fontSize * 0.96],
          [cursorX + radW * 0.92, topY],
          [cursorX + radW + innerW + padRight, topY],
        ],
      ];

      const drawRad = () => {
        for (const stroke of radStrokes) {
          for (let pIdx = 0; pIdx < stroke.length - 1; pIdx++) {
            if (state.drawnSegs >= targetSegs) return false;
            const segProg = Math.min(1, targetSegs - state.drawnSegs);
            const [x0, y0] = stroke[pIdx];
            const [x1f, y1f] = stroke[pIdx + 1];
            const x1 = x0 + (x1f - x0) * segProg;
            const y1 = y0 + (y1f - y0) * segProg;
            ctx.lineWidth = baseWidth * 1.08;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
            state.nibPos = { x: x1, y: y1 };
            state.drawnSegs++;
          }
        }
        return true;
      };

      const drawInner = () => {
        drawMathSegmentsRecursive(
          ctx,
          innerSegments,
          cursorX + radW + fontSize * 0.04,
          startY + fontSize * 0.08,
          innerFont,
          baseWidth * 0.95,
          jitterAmp,
          penStyle,
          targetSegs,
          state
        );
      };

      if (seg.digitsFirst) {
        drawInner();
        if (!drawRad()) return cursorX;
      } else {
        if (!drawRad()) return cursorX;
        drawInner();
      }

      cursorX += radW + innerW + padRight;
      continue;
    }

    const glyph = getGlyph(seg.ch);
    const scale = seg.isSup ? 0.62 : 1.0;
    const gFont = fontSize * scale;
    const gY = seg.isSup ? startY - fontSize * 0.16 : startY;
    const charW = glyph.width * gFont;

    for (let sIdx = 0; sIdx < glyph.strokes.length; sIdx++) {
      const stroke = glyph.strokes[sIdx];
      if (stroke.length < 2) continue;

      for (let pIdx = 0; pIdx < stroke.length - 1; pIdx++) {
        if (state.drawnSegs >= targetSegs) {
          return cursorX;
        }

        const segProgress = Math.min(1, targetSegs - state.drawnSegs);
        const [x0n, y0n] = stroke[pIdx];
        const [x1n, y1n] = stroke[pIdx + 1];

        const x0 = cursorX + x0n * gFont + microJitter(cIdx * 31 + pIdx, jitterAmp);
        const y0 = gY + y0n * gFont + microJitter(cIdx * 17 + pIdx + 5, jitterAmp);
        const x1Full = cursorX + x1n * gFont + microJitter(cIdx * 31 + pIdx + 1, jitterAmp);
        const y1Full = gY + y1n * gFont + microJitter(cIdx * 17 + pIdx + 6, jitterAmp);

        const x1 = x0 + (x1Full - x0) * segProgress;
        const y1 = y0 + (y1Full - y0) * segProgress;

        const segLen = Math.hypot(x1Full - x0, y1Full - y0);
        const velFactor =
          penStyle === 'fountain'
            ? Math.max(0.82, Math.min(1.22, 1.12 - segLen / (gFont * 1.5)))
            : 1.0;

        ctx.lineWidth = baseWidth * (seg.isSup ? 0.82 : velFactor);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        state.nibPos = { x: x1, y: y1 };
        state.drawnSegs++;
      }
    }

    cursorX += charW;
  }

  return cursorX;
}

function drawBezierArrow(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  width: number,
  height: number,
  progress: number,
  penStyle: PenStyle
): { x: number; y: number } | null {
  const from = ev.from_norm ?? [0.25, 0.25];
  const to = ev.to_norm ?? [0.2, 0.45];

  const x0 = from[0] * width;
  const y0 = from[1] * height;
  const x2 = to[0] * width;
  const y2 = to[1] * height;
  const cx = (x0 + x2) / 2 - (y2 - y0) * 0.16;
  const cy = (y0 + y2) / 2 + (x2 - x0) * 0.08;

  const steps = Math.max(2, Math.floor(28 * progress));
  ctx.save();
  ctx.strokeStyle = ev.color || '#DC2626';
  ctx.fillStyle = ev.color || '#DC2626';
  ctx.lineWidth = getPenWidth(width, penStyle) * 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();

  let lastX = x0;
  let lastY = y0;
  let prevX = x0;
  let prevY = y0;

  for (let i = 0; i <= steps; i++) {
    const t = i / 28;
    const inv = 1 - t;
    const px = inv * inv * x0 + 2 * inv * t * cx + t * t * x2;
    const py = inv * inv * y0 + 2 * inv * t * cy + t * t * y2;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
    prevX = lastX;
    prevY = lastY;
    lastX = px;
    lastY = py;
  }
  ctx.stroke();

  // Draw arrowhead once progress > 0.85
  if (progress > 0.85) {
    const angle = Math.atan2(lastY - prevY, lastX - prevX);
    const headLen = Math.max(10, width * 0.012);
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(lastX - headLen * Math.cos(angle - Math.PI / 6), lastY - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(lastX - headLen * Math.cos(angle + Math.PI / 6), lastY - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  }

  ctx.restore();
  return { x: lastX, y: lastY };
}

function drawAnswerBox(
  ctx: CanvasRenderingContext2D,
  ev: AnnotationEvent,
  width: number,
  height: number,
  progress: number,
  penStyle: PenStyle,
  handwritingFont: HandwritingFont,
  occupiedLines: Array<{ y: number; x0: number; x1: number; h: number }>,
  mimicProfile?: HandwritingProfile | null
): { x: number; y: number } | null {
  const bbox = ev.norm_bbox ?? [0.08, 0.72, 0.4, 0.09];
  const x = bbox[0] * width;
  let y = bbox[1] * height;
  const color = ev.color || '#16A34A';

  const cssFamily = resolveFontFamily(handwritingFont, mimicProfile);
  const text = ev.text || '';
  const segs = parseMathSegments(text);

  let fontSize = Math.max(18, height * 0.036);
  let textW = 0;
  if (text) {
    textW = cssFamily
      ? measureStyledSegments(ctx, segs, fontSize, cssFamily) * (mimicProfile?.letterSpacing ?? 1)
      : measureMathSegmentsWidth(segs, fontSize);
  }

  const w = ev.manualLayout
    ? Math.max(60, bbox[2] * width)
    : Math.max(bbox[2] * width, textW + 44);
  const h = ev.manualLayout
    ? Math.max(32, bbox[3] * height)
    : Math.max(bbox[3] * height, fontSize * 1.85);

  if (text && textW > w - 24) {
    fontSize = Math.max(12, fontSize * ((w - 24) / Math.max(1, textW)));
    textW = cssFamily
      ? measureStyledSegments(ctx, segs, fontSize, cssFamily) * (mimicProfile?.letterSpacing ?? 1)
      : measureMathSegmentsWidth(segs, fontSize);
  }

  // Prevent AI-generated answer_box from overlapping previous lines unless manually positioned
  if (!ev.manualLayout) {
    for (const prev of occupiedLines) {
      const horizOverlap = x < prev.x1 + 20 && x + w > prev.x0 - 20;
      if (horizOverlap && y < prev.y + prev.h * 1.48) {
        y = prev.y + prev.h * 1.55;
      }
    }
  }
  y = Math.max(8, Math.min(height - h - 8, y));
  occupiedLines.push({ y, x0: x, x1: x + w, h });

  // Exact 3-phase sequence:
  // Phase 1 (0.00 -> 0.50): Write the final answer first
  // Phase 2 (0.50 -> 0.80): Draw the green box around it
  // Phase 3 (0.80 -> 1.00): Fill the box with translucent green
  const textProgress = Math.min(1, progress / 0.5);
  const boxProgress = Math.max(0, Math.min(1, (progress - 0.5) / 0.3));
  const fillProgress = Math.max(0, Math.min(1, (progress - 0.8) / 0.2));

  let nibPos = { x: x + 20, y: y + h * 0.5 };

  // Phase 3: Fill green after box is drawn
  if (fillProgress > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(22, 163, 74, ${(0.16 * fillProgress).toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.restore();
  }

  // Phase 1: Write answer text first
  if (text && textProgress > 0) {
    const padX = Math.max(18, (w - textW) / 2);
    const textY = y + (h - fontSize) / 2;
    const tip = drawHersheyTextProgressive(
      ctx,
      text,
      x + padX,
      textY,
      fontSize,
      color,
      textProgress,
      width,
      penStyle,
      handwritingFont,
      mimicProfile
    );
    if (tip && progress <= 0.5) nibPos = tip;
  }

  // Phase 2: Draw green box outline around the written answer
  if (boxProgress > 0) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = getPenWidth(width, penStyle) * 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const perimeter = 2 * (w + h);
    const drawn = perimeter * boxProgress;

    ctx.beginPath();
    ctx.moveTo(x, y);
    if (drawn <= w) {
      ctx.lineTo(x + drawn, y);
      nibPos = { x: x + drawn, y };
    } else if (drawn <= w + h) {
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + (drawn - w));
      nibPos = { x: x + w, y: y + (drawn - w) };
    } else if (drawn <= 2 * w + h) {
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w - (drawn - w - h), y + h);
      nibPos = { x: x + w - (drawn - w - h), y: y + h };
    } else {
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x, y + h - (drawn - 2 * w - h));
      nibPos = { x, y: y + h - (drawn - 2 * w - h) };
    }
    ctx.stroke();
    ctx.restore();
  }

  return nibPos;
}

function getPenWidth(canvasWidth: number, penStyle: PenStyle): number {
  const base = Math.max(2.1, canvasWidth * 0.0025);
  if (penStyle === 'marker') return base * 1.4;
  if (penStyle === 'chalk') return base * 1.6;
  return base;
}

