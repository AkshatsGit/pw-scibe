import JSZip from 'jszip';

export interface LoadedDocumentPage {
  dataUrl: string;
  mimeType: string;
  pageCount: number;
  currentPage: number;
  kind: 'image' | 'pdf' | 'pptx';
}

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'];
const AUDIO_EXTS = ['mp3', 'mpeg', 'mpga', 'wav', 'm4a', 'mp4', 'aac', 'ogg', 'opus', 'flac', 'webm'];

function getExt(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

export function isSupportedDocumentFile(file: File): boolean {
  const ext = getExt(file.name);
  if (file.type.startsWith('image/') || file.type === 'application/pdf') return true;
  if (ext === 'pdf' || ext === 'pptx' || IMAGE_EXTS.includes(ext)) return true;
  return file.type.includes('presentationml');
}

export function isSupportedAudioFile(file: File): boolean {
  const ext = getExt(file.name);
  if (file.type.startsWith('audio/') || file.type === 'video/webm' || file.type === 'video/mp4') {
    return true;
  }
  return AUDIO_EXTS.includes(ext);
}

export function normalizeAudioMimeType(file: Blob & { name?: string }): string {
  const raw = (file.type || '').toLowerCase();
  const ext = file.name ? getExt(file.name) : '';

  if (raw === 'audio/mpeg' || raw === 'audio/mp3' || ext === 'mpeg' || ext === 'mp3' || ext === 'mpga') {
    return 'audio/mp3';
  }
  if (raw === 'audio/x-wav' || raw === 'audio/wav' || raw === 'audio/wave' || ext === 'wav') {
    return 'audio/wav';
  }
  if (raw === 'audio/x-m4a' || raw === 'audio/m4a' || raw === 'audio/mp4' || ext === 'm4a' || ext === 'mp4') {
    return 'audio/mp4';
  }
  if (raw === 'audio/aac' || ext === 'aac') return 'audio/aac';
  if (raw === 'audio/ogg' || ext === 'ogg' || ext === 'opus') return 'audio/ogg';
  if (raw === 'audio/flac' || raw === 'audio/x-flac' || ext === 'flac') return 'audio/flac';
  if (raw === 'audio/webm' || raw === 'video/webm' || ext === 'webm') return 'audio/webm';

  return raw && raw.startsWith('audio/') ? raw : 'audio/mp3';
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Loads an Image, PDF, or PPTX file and renders the requested page/slide
 * onto a crisp PNG data URL ready for whitespace scanning & smartboard rendering.
 */
export async function loadDocumentAsImage(
  file: File,
  pageNumber = 1
): Promise<LoadedDocumentPage> {
  const ext = getExt(file.name);

  if (file.type === 'application/pdf' || ext === 'pdf') {
    return renderPdfPage(file, pageNumber);
  }

  if (ext === 'pptx' || file.type.includes('presentationml')) {
    return renderPptxSlide(file, pageNumber);
  }

  // Standard image formats (PNG, JPG, WEBP, GIF, BMP, SVG) -> normalize to PNG data URL
  const rawUrl = await fileToDataUrl(file);
  const pngUrl = await rasterizeImageToPng(rawUrl);
  return {
    dataUrl: pngUrl,
    mimeType: 'image/png',
    pageCount: 1,
    currentPage: 1,
    kind: 'image',
  };
}

function rasterizeImageToPng(srcUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.max(800, Math.min(1920, img.naturalWidth || 1600));
      const h = Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w) || 900;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(srcUrl);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = srcUrl;
  });
}

async function renderPdfPage(file: File, pageNumber: number): Promise<LoadedDocumentPage> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const clampedPage = Math.max(1, Math.min(pdf.numPages, pageNumber));
  const page = await pdf.getPage(clampedPage);

  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.max(1.5, Math.min(3, 1600 / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for PDF rendering');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
    pageCount: pdf.numPages,
    currentPage: clampedPage,
    kind: 'pdf',
  };
}

async function renderPptxSlide(file: File, slideNumber: number): Promise<LoadedDocumentPage> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/)?.[1] || '0', 10);
      return na - nb;
    });

  if (slideFiles.length === 0) {
    throw new Error('No slides found inside PPTX archive.');
  }

  const clampedSlide = Math.max(1, Math.min(slideFiles.length, slideNumber));
  const slidePath = slideFiles[clampedSlide - 1];
  const slideXml = await zip.file(slidePath)?.async('text');

  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 1600, 900);

  // Extract paragraphs from slide XML
  const paragraphs: string[] = [];
  if (slideXml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(slideXml, 'application/xml');
    const pNodes = Array.from(doc.getElementsByTagName('a:p'));
    for (const p of pNodes) {
      const tNodes = Array.from(p.getElementsByTagName('a:t'));
      const line = tNodes.map((n) => n.textContent || '').join('').trim();
      if (line) paragraphs.push(line);
    }
  }

  // Check for embedded images on this slide via .rels
  const slideFileName = slidePath.split('/').pop()!;
  const relsPath = `ppt/slides/_rels/${slideFileName}.rels`;
  const relsXml = await zip.file(relsPath)?.async('text');
  const embeddedImages: HTMLImageElement[] = [];

  if (relsXml) {
    const parser = new DOMParser();
    const relDoc = parser.parseFromString(relsXml, 'application/xml');
    const rels = Array.from(relDoc.getElementsByTagName('Relationship'));
    for (const rel of rels) {
      const target = rel.getAttribute('Target') || '';
      if (target.includes('../media/')) {
        const mediaPath = 'ppt/' + target.replace('../', '');
        const mediaFile = zip.file(mediaPath);
        if (mediaFile) {
          const blob = await mediaFile.async('blob');
          const url = URL.createObjectURL(blob);
          try {
            const img = await new Promise<HTMLImageElement>((res, rej) => {
              const el = new Image();
              el.onload = () => res(el);
              el.onerror = rej;
              el.src = url;
            });
            embeddedImages.push(img);
          } catch {
            // Skip unsupported embedded media
          } finally {
            URL.revokeObjectURL(url);
          }
        }
      }
    }
  }

  // Render header tag
  ctx.fillStyle = '#5A4BDA';
  ctx.fillRect(72, 46, 130, 30);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 15px Inter, system-ui, sans-serif';
  ctx.fillText(`SLIDE ${clampedSlide}/${slideFiles.length}`, 86, 66);

  // Render slide text cleanly at the top, leaving whitespace below for solving
  ctx.fillStyle = '#111827';
  let y = 130;
  const maxTextW = embeddedImages.length > 0 ? 920 : 1440;

  for (let i = 0; i < paragraphs.length && y < 440; i++) {
    ctx.font = i === 0 ? 'bold 30px Georgia, serif' : '500 26px Georgia, serif';
    const words = paragraphs[i].split(/\s+/);
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxTextW && line) {
        ctx.fillText(line, 72, y);
        line = w;
        y += 40;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, 72, y);
      y += 46;
    }
  }

  // Draw first embedded diagram on the right side if present
  if (embeddedImages.length > 0) {
    const img = embeddedImages[0];
    const boxW = 480;
    const boxH = 280;
    const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, 1040, 100, dw, dh);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
    pageCount: slideFiles.length,
    currentPage: clampedSlide,
    kind: 'pptx',
  };
}

