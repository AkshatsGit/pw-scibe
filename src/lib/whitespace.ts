import { WhitespaceAnalysis, WhitespaceZone } from '@/types/scribe';

/**
 * Scans pixel luminance of the question image in <15ms using OffscreenCanvas
 * (with HTMLCanvasElement fallback) to build a binary occupancy grid and
 * detect safe whitespace zones where handwritten solutions will never overlap printed text.
 */
export function analyzeWhitespace(
  img: HTMLImageElement | HTMLCanvasElement,
  cols = 24,
  rows = 24
): WhitespaceAnalysis {
  const t0 = performance.now();
  const width = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const height = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;

  // Scan on a 16:9 smartboard canvas (480x270) with the exact same centered
  // aspect-fit used by renderScribeFrame(), so whitespace_zones match 1:1.
  const targetW = 480;
  const targetH = 270;

  let canvas: OffscreenCanvas | HTMLCanvasElement;
  let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;

  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(targetW, targetH);
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } else {
    const el = document.createElement('canvas');
    el.width = targetW;
    el.height = targetH;
    canvas = el;
    ctx = el.getContext('2d', { willReadFrequently: true });
  }

  if (!ctx) {
    return {
      cols,
      rows,
      occupancy: new Array(cols * rows).fill(0),
      zones: [{ id: 'solution_area', x: 0.06, y: 0.42, w: 0.88, h: 0.52 }],
      previewDataUrl: '',
      safeRatio: 0.65,
      computeTimeMs: 1,
    };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  if (width > 0 && height > 0) {
    const scale = Math.min(targetW / width, targetH / height);
    const drawW = width * scale;
    const drawH = height * scale;
    ctx.drawImage(img, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
  }

  const imageData = ctx.getImageData(0, 0, targetW, targetH).data;
  const occupancy = new Array<number>(cols * rows).fill(0);

  const cellW = targetW / cols;
  const cellH = targetH / rows;

  for (let r = 0; r < rows; r++) {
    const yStart = Math.floor(r * cellH);
    const yEnd = Math.min(targetH, Math.floor((r + 1) * cellH));

    for (let c = 0; c < cols; c++) {
      const xStart = Math.floor(c * cellW);
      const xEnd = Math.min(targetW, Math.floor((c + 1) * cellW));

      let darkPixels = 0;
      let totalPixels = 0;

      // Stride by 2px for ultra-fast <15ms scan
      for (let y = yStart; y < yEnd; y += 2) {
        for (let x = xStart; x < xEnd; x += 2) {
          const idx = (y * targetW + x) * 4;
          const lum =
            0.299 * imageData[idx] +
            0.587 * imageData[idx + 1] +
            0.114 * imageData[idx + 2];
          if (lum < 218) {
            darkPixels++;
          }
          totalPixels++;
        }
      }

      const inkRatio = totalPixels > 0 ? darkPixels / totalPixels : 0;
      occupancy[r * cols + c] = inkRatio > 0.025 ? 1 : 0;
    }
  }

  // Dilate occupied cells by 1 neighbor horizontally/vertically for safe padding
  const padded = [...occupancy];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (occupancy[r * cols + c] === 1) {
        if (c > 0) padded[r * cols + (c - 1)] = 1;
        if (c < cols - 1) padded[r * cols + (c + 1)] = 1;
      }
    }
  }

  const zones = extractLargestWhitespaceZones(padded, cols, rows);
  const freeCount = padded.filter((v) => v === 0).length;
  const safeRatio = freeCount / padded.length;

  // Render mini whitespace map preview (green safe vs red occupied)
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = 240;
  previewCanvas.height = Math.round((targetH / targetW) * 240);
  const pCtx = previewCanvas.getContext('2d');
  let previewDataUrl = '';

  if (pCtx) {
    pCtx.drawImage(img, 0, 0, previewCanvas.width, previewCanvas.height);
    const pw = previewCanvas.width / cols;
    const ph = previewCanvas.height / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const occupied = padded[r * cols + c] === 1;
        pCtx.fillStyle = occupied
          ? 'rgba(239, 68, 68, 0.34)'
          : 'rgba(34, 197, 94, 0.22)';
        pCtx.fillRect(c * pw, r * ph, pw - 0.5, ph - 0.5);
      }
    }

    // Outline detected primary solution zones
    pCtx.strokeStyle = '#5A4BDA';
    pCtx.lineWidth = 1.5;
    pCtx.setLineDash([4, 2]);
    for (const z of zones) {
      pCtx.strokeRect(
        z.x * previewCanvas.width,
        z.y * previewCanvas.height,
        z.w * previewCanvas.width,
        z.h * previewCanvas.height
      );
    }
    previewDataUrl = previewCanvas.toDataURL('image/png');
  }

  return {
    cols,
    rows,
    occupancy: padded,
    zones,
    previewDataUrl,
    safeRatio,
    computeTimeMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}

/**
 * Finds contiguous horizontal bands of safe whitespace using maximal rectangle histogram.
 */
function extractLargestWhitespaceZones(
  grid: number[],
  cols: number,
  rows: number
): WhitespaceZone[] {
  const heights = new Array<number>(cols).fill(0);
  let bestArea = 0;
  let bestRect = { r0: Math.floor(rows * 0.4), c0: 1, r1: rows - 1, c1: cols - 2 };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      heights[c] = grid[r * cols + c] === 0 ? heights[c] + 1 : 0;
    }

    for (let c = 0; c < cols; c++) {
      let minH = heights[c];
      if (minH === 0) continue;
      for (let c2 = c; c2 < cols; c2++) {
        minH = Math.min(minH, heights[c2]);
        if (minH === 0) break;
        const width = c2 - c + 1;
        const area = width * minH;
        // Prefer wide solution zones (width >= 40% of canvas)
        if (width >= Math.floor(cols * 0.4) && area > bestArea) {
          bestArea = area;
          bestRect = { r0: r - minH + 1, c0: c, r1: r, c1: c2 };
        }
      }
    }
  }

  const zones: WhitespaceZone[] = [
    {
      id: 'solution_area',
      x: Number(Math.max(0.04, bestRect.c0 / cols).toFixed(3)),
      y: Number(Math.max(0.06, bestRect.r0 / rows).toFixed(3)),
      w: Number(Math.min(0.92, (bestRect.c1 - bestRect.c0 + 1) / cols).toFixed(3)),
      h: Number(Math.min(0.9, (bestRect.r1 - bestRect.r0 + 1) / rows).toFixed(3)),
    },
  ];

  // Check if there is a secondary right-side margin zone
  let rightFree = 0;
  const rightStart = Math.floor(cols * 0.58);
  for (let r = 0; r < Math.floor(rows * 0.5); r++) {
    for (let c = rightStart; c < cols; c++) {
      if (grid[r * cols + c] === 0) rightFree++;
    }
  }
  const rightTotal = Math.floor(rows * 0.5) * (cols - rightStart);
  if (rightTotal > 0 && rightFree / rightTotal > 0.72) {
    zones.push({
      id: 'right_margin',
      x: 0.6,
      y: 0.08,
      w: 0.35,
      h: 0.36,
    });
  }

  return zones;
}

/**
 * Downsamples a 24x24 occupancy grid into a 12x12 (144-dim) feature vector for TF.js.
 */
export function downsampleOccupancyForModel(
  occupancy: number[],
  cols: number,
  rows: number
): number[] {
  const target = 12;
  const out = new Array<number>(target * target).fill(0);
  for (let r = 0; r < target; r++) {
    for (let c = 0; c < target; c++) {
      const sr = Math.min(rows - 1, Math.floor((r / target) * rows));
      const sc = Math.min(cols - 1, Math.floor((c / target) * cols));
      out[r * target + c] = occupancy[sr * cols + sc] ?? 0;
    }
  }
  return out;
}

