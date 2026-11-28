'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  PenTool,
  Grid,
  Sparkles,
  Activity,
  Upload,
  Plus,
  Trash2,
  Maximize2,
  Minimize2,
  ZoomIn,
} from 'lucide-react';
import {
  AnnotationEvent,
  AnnotationPlan,
  HandwritingFont,
  HandwritingProfile,
  PenPointerId,
  PenStyle,
  ShadowComparison,
  SheetGrid,
} from '@/types/scribe';
import { renderScribeFrame } from '@/lib/strokeRenderer';

interface SmartboardStageProps {
  plan: AnnotationPlan | null;
  imageEl: HTMLImageElement | null;
  currentTimeSec: number;
  durationSec: number;
  isPlaying: boolean;
  playbackRate: number;
  penStyle: PenStyle;
  penPointer: PenPointerId;
  handwritingFont: HandwritingFont;
  mimicProfile: HandwritingProfile | null;
  magnifyScale: number;
  customPenImage: HTMLImageElement | null;
  sheetGrid: SheetGrid;
  shadowComparison: ShadowComparison | null;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onRestart: () => void;
  onPlaybackRateChange: (r: number) => void;
  onPenStyleChange: (p: PenStyle) => void;
  onPenPointerChange: (p: PenPointerId) => void;
  onHandwritingFontChange: (f: HandwritingFont) => void;
  onMagnifyScaleChange: (s: number) => void;
  onUploadCustomPen: (file: File) => void;
  onSheetGridChange: (g: SheetGrid) => void;
  onUpdateAnnotation: (id: string, patch: Partial<AnnotationEvent>) => void;
  onDeleteAnnotation: (id: string) => void;
  onAddAnnotation: (type?: 'handwrite_text' | 'magnify_option') => string;
}

const EVENT_COLORS: Record<string, string> = {
  highlight_box: '#FACC15',
  circle_term: '#EF4444',
  magnify_option: '#A855F7',
  handwrite_text: '#3B82F6',
  handwrite_equation: '#1D4ED8',
  draw_arrow: '#EF4444',
  answer_box: '#16A34A',
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}

export function SmartboardStage({
  plan,
  imageEl,
  currentTimeSec,
  durationSec,
  isPlaying,
  playbackRate,
  penStyle,
  penPointer,
  handwritingFont,
  mimicProfile,
  magnifyScale,
  customPenImage,
  sheetGrid,
  shadowComparison,
  onTogglePlay,
  onSeek,
  onRestart,
  onPlaybackRateChange,
  onPenStyleChange,
  onPenPointerChange,
  onHandwritingFontChange,
  onMagnifyScaleChange,
  onUploadCustomPen,
  onSheetGridChange,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onAddAnnotation,
}: SmartboardStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageRef.current) {
        await stageRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen permission errors
    }
  };
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'trim-left' | 'trim-right';
    startX: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const selectedClip =
    plan?.annotations.find((a) => a.id === selectedClipId) ?? null;

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      const track = timelineRef.current;
      if (!drag || !track || durationSec <= 0) return;
      const rect = track.getBoundingClientRect();
      const dt = ((e.clientX - drag.startX) / Math.max(1, rect.width)) * durationSec;
      if (drag.mode === 'move') {
        const len = drag.origEnd - drag.origStart;
        const nextStart = Math.max(0, Math.min(durationSec - len, drag.origStart + dt));
        onUpdateAnnotation(drag.id, {
          start_sec: Number(nextStart.toFixed(2)),
          end_sec: Number((nextStart + len).toFixed(2)),
        });
      } else if (drag.mode === 'trim-left') {
        const nextStart = Math.max(0, Math.min(drag.origEnd - 0.25, drag.origStart + dt));
        onUpdateAnnotation(drag.id, { start_sec: Number(nextStart.toFixed(2)) });
      } else if (drag.mode === 'trim-right') {
        const nextEnd = Math.min(durationSec, Math.max(drag.origStart + 0.25, drag.origEnd + dt));
        onUpdateAnnotation(drag.id, { end_sec: Number(nextEnd.toFixed(2)) });
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [durationSec, onUpdateAnnotation]);

  // Render high-DPI canvas frame whenever time, plan, image, or style changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const displayW = 1280;
    const displayH = 720;

    if (canvas.width !== displayW * dpr || canvas.height !== displayH * dpr) {
      canvas.width = displayW * dpr;
      canvas.height = displayH * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    renderScribeFrame(ctx, {
      width: displayW,
      height: displayH,
      currentTimeSec,
      plan,
      image: imageEl,
      penStyle,
      penPointer,
      handwritingFont,
      mimicProfile,
      magnifyScale,
      customPenImage,
      sheetGrid,
      showStylusNib: isPlaying || (currentTimeSec > 0 && currentTimeSec < durationSec),
      selectedClipId: isPlaying ? null : selectedClipId,
    });
    ctx.restore();
  }, [currentTimeSec, plan, imageEl, penStyle, penPointer, handwritingFont, mimicProfile, magnifyScale, customPenImage, sheetGrid, isPlaying, durationSec, selectedClipId]);

  const canvasDragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startNormX: number;
    startNormY: number;
    origBox: [number, number, number, number];
    isBbox: boolean;
  } | null>(null);

  const getNormCoordsFromCanvasEvent = (e: React.MouseEvent<HTMLCanvasElement> | MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0, ny: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      nx: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      ny: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  useEffect(() => {
    const onWinMove = (e: MouseEvent) => {
      const cd = canvasDragRef.current;
      if (!cd) return;
      const { nx, ny } = getNormCoordsFromCanvasEvent(e);
      const dx = nx - cd.startNormX;
      const dy = ny - cd.startNormY;

      if (cd.mode === 'move') {
        const nextX = Math.max(0.01, Math.min(0.92, cd.origBox[0] + dx));
        const nextY = Math.max(0.02, Math.min(0.92, cd.origBox[1] + dy));
        if (cd.isBbox) {
          onUpdateAnnotation(cd.id, {
            manualLayout: true,
            norm_bbox: [
              Number(nextX.toFixed(3)),
              Number(nextY.toFixed(3)),
              cd.origBox[2],
              cd.origBox[3],
            ],
          });
        } else {
          onUpdateAnnotation(cd.id, {
            manualLayout: true,
            norm_pos: [Number(nextX.toFixed(3)), Number(nextY.toFixed(3))],
          });
        }
      } else if (cd.mode === 'resize' && cd.isBbox) {
        const nextW = Math.max(0.05, Math.min(0.95 - cd.origBox[0], cd.origBox[2] + dx));
        const nextH = Math.max(0.03, Math.min(0.95 - cd.origBox[1], cd.origBox[3] + dy));
        onUpdateAnnotation(cd.id, {
          manualLayout: true,
          norm_bbox: [
            cd.origBox[0],
            cd.origBox[1],
            Number(nextW.toFixed(3)),
            Number(nextH.toFixed(3)),
          ],
        });
      }
    };
    const onWinUp = () => {
      canvasDragRef.current = null;
    };
    window.addEventListener('mousemove', onWinMove);
    window.addEventListener('mouseup', onWinUp);
    return () => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
    };
  }, [onUpdateAnnotation]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!plan || isPlaying) return;
    const { nx, ny } = getNormCoordsFromCanvasEvent(e);

    // Check if user clicked resize corner or body of currently selected clip
    if (selectedClip) {
      const box: [number, number, number, number] = selectedClip.norm_bbox
        ? selectedClip.norm_bbox
        : [
            selectedClip.norm_pos?.[0] ?? 0.08,
            selectedClip.norm_pos?.[1] ?? 0.5,
            0.35,
            0.07,
          ];
      if (
        selectedClip.norm_bbox &&
        Math.abs(nx - (box[0] + box[2])) < 0.025 &&
        Math.abs(ny - (box[1] + box[3])) < 0.035
      ) {
        canvasDragRef.current = {
          id: selectedClip.id,
          mode: 'resize',
          startNormX: nx,
          startNormY: ny,
          origBox: [...box] as [number, number, number, number],
          isBbox: true,
        };
        return;
      }
      if (
        nx >= box[0] - 0.02 &&
        nx <= box[0] + box[2] + 0.02 &&
        ny >= box[1] - 0.02 &&
        ny <= box[1] + box[3] + 0.02
      ) {
        canvasDragRef.current = {
          id: selectedClip.id,
          mode: 'move',
          startNormX: nx,
          startNormY: ny,
          origBox: [...box] as [number, number, number, number],
          isBbox: Boolean(selectedClip.norm_bbox),
        };
        return;
      }
    }

    // Otherwise hit-test any visible annotation at currentTimeSec to select & drag it
    const visible = [...plan.annotations]
      .reverse()
      .find((ev) => {
        if (currentTimeSec < ev.start_sec) return false;
        const box: [number, number, number, number] = ev.norm_bbox
          ? ev.norm_bbox
          : [ev.norm_pos?.[0] ?? 0.08, ev.norm_pos?.[1] ?? 0.5, 0.35, 0.07];
        return (
          nx >= box[0] - 0.02 &&
          nx <= box[0] + box[2] + 0.02 &&
          ny >= box[1] - 0.02 &&
          ny <= box[1] + box[3] + 0.02
        );
      });

    if (visible) {
      setSelectedClipId(visible.id);
      const box: [number, number, number, number] = visible.norm_bbox
        ? visible.norm_bbox
        : [visible.norm_pos?.[0] ?? 0.08, visible.norm_pos?.[1] ?? 0.5, 0.35, 0.07];
      canvasDragRef.current = {
        id: visible.id,
        mode: 'move',
        startNormX: nx,
        startNormY: ny,
        origBox: [...box] as [number, number, number, number],
        isBbox: Boolean(visible.norm_bbox),
      };
    }
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * Math.max(1, durationSec));
  };

  return (
    <section
      ref={stageRef}
      className="flex-1 flex flex-col bg-[#09090B] min-w-0 overflow-y-auto"
    >
      {/* Stage Top Sub-Bar */}
      <div className="px-4 py-2.5 border-b border-[#242429] bg-[#121215]/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {/* Pen Style Selector */}
          <div className="flex items-center gap-1 bg-[#09090B] border border-[#242429] rounded-lg px-2 py-1">
            <PenTool className="w-3.5 h-3.5 text-[#A59BFF]" />
            <span className="text-[11px] text-zinc-400 mr-1">Pen:</span>
            {(['fountain', 'marker', 'chalk'] as PenStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => onPenStyleChange(style)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize cursor-pointer transition ${
                  penStyle === style
                    ? 'bg-[#5A4BDA] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {style === 'fountain' ? 'Fountain Stylus' : style === 'marker' ? 'Fine Marker' : 'Chalk'}
              </button>
            ))}
          </div>

          {/* Pen Pointer Icon Selector + Custom Upload */}
          <div className="flex items-center gap-1 bg-[#09090B] border border-[#242429] rounded-lg px-2 py-1">
            <span className="text-[11px] text-zinc-400 mr-1">Pointer:</span>
            <select
              value={penPointer}
              onChange={(e) => onPenPointerChange(e.target.value as PenPointerId)}
              className="bg-transparent text-[11px] font-medium text-zinc-200 focus:outline-none cursor-pointer"
            >
              <option value="pw-stylus" className="bg-[#121215]">PW Stylus</option>
              <option value="fountain-nib" className="bg-[#121215]">Gold Fountain</option>
              <option value="apple-pencil" className="bg-[#121215]">White Pencil</option>
              <option value="highlighter" className="bg-[#121215]">Marker</option>
              {customPenImage && (
                <option value="custom" className="bg-[#121215]">Custom Icon</option>
              )}
            </select>
            <label
              title="Upload custom pen icon (PNG/SVG/WEBP)"
              className="ml-1 p-1 rounded bg-[#18181D] hover:bg-[#27272A] text-zinc-300 cursor-pointer transition"
            >
              <input
                type="file"
                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadCustomPen(f);
                }}
              />
              <Upload className="w-3 h-3" />
            </label>
          </div>

          {/* Handwriting Font Selector */}
          <div className="flex items-center gap-1 bg-[#09090B] border border-[#242429] rounded-lg px-2 py-1">
            <span className="text-[11px] text-zinc-400 mr-1">Font:</span>
            <select
              value={handwritingFont}
              onChange={(e) => onHandwritingFontChange(e.target.value as HandwritingFont)}
              className="bg-transparent text-[11px] font-medium text-zinc-200 focus:outline-none cursor-pointer"
            >
              <option value="kalam" className="bg-[#121215]">Kalam (Marker)</option>
              <option value="caveat" className="bg-[#121215]">Caveat (Cursive)</option>
              <option value="patrick" className="bg-[#121215]">Patrick (Neat)</option>
              <option value="hershey" className="bg-[#121215]">Classic Vector</option>
              <option value="sans" className="bg-[#121215]">Clean Sans</option>
              {mimicProfile && (
                <option value="mimic" className="bg-[#121215]">
                  Cloned ({mimicProfile.sampleCount}p Mimic)
                </option>
              )}
            </select>
          </div>

          {/* Manual Option Magnification Slider */}
          <div className="flex items-center gap-1.5 bg-[#09090B] border border-[#242429] rounded-lg px-2 py-1">
            <span className="text-[11px] text-zinc-400">Zoom:</span>
            <input
              type="range"
              min={1}
              max={1.5}
              step={0.02}
              value={magnifyScale}
              onChange={(e) => onMagnifyScaleChange(Number(e.target.value))}
              className="w-14 accent-[#5A4BDA] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-zinc-300 w-7">
              {magnifyScale.toFixed(2)}x
            </span>
          </div>

          {/* Sheet Grid Toggle */}
          <div className="flex items-center gap-1 bg-[#09090B] border border-[#242429] rounded-lg px-2 py-1">
            <Grid className="w-3.5 h-3.5 text-zinc-400" />
            {(['none', 'ruled', 'dots'] as SheetGrid[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onSheetGridChange(g)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize cursor-pointer transition ${
                  sheetGrid === g
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          {/* Fullscreen Viewer Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'View Fullscreen'}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#09090B] hover:bg-zinc-800 border border-[#242429] text-[11px] font-medium text-zinc-200 cursor-pointer transition"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-[#A59BFF]" />
                <span>Exit</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-[#A59BFF]" />
                <span>Fullscreen</span>
              </>
            )}
          </button>
        </div>

        {/* Shadow Mode Live Alignment Pill */}
        {shadowComparison && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#5A4BDA]/15 border border-[#5A4BDA]/35 text-[11px]">
            <Activity className="w-3.5 h-3.5 text-[#A59BFF]" />
            <span className="text-zinc-300">
              Confidence:{' '}
              <strong className="text-white">{shadowComparison.studentConfidence}%</strong>
            </span>
            <span className="text-zinc-500">•</span>
            <span className="text-zinc-300">
              IoU Alignment:{' '}
              <strong className="text-emerald-400">{shadowComparison.iouAlignment}%</strong>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#5A4BDA] text-white text-[10px] font-semibold uppercase">
              {shadowComparison.activeSource}
            </span>
          </div>
        )}
      </div>

      {/* Center White Smartboard Canvas */}
      <div
        ref={containerRef}
        className="flex-1 flex items-center justify-center p-4 md:p-6 overflow-hidden bg-[#09090B]"
      >
        <div className="relative w-full max-w-5xl aspect-video rounded-2xl overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.7)] border border-[#242429] bg-white">
          <canvas
            ref={canvasRef}
            onMouseDown={handleCanvasMouseDown}
            title={isPlaying ? '' : 'Click & drag any annotation on the canvas to reposition (or drag corner to resize box)'}
            className={`w-full h-full block ${isPlaying ? '' : 'cursor-move'}`}
          />
          {!imageEl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/95 text-zinc-800 p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#5A4BDA]/10 text-[#5A4BDA] flex items-center justify-center mb-3">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-zinc-900">
                PW Smartboard Canvas Ready
              </h3>
              <p className="text-xs text-zinc-500 max-w-sm mt-1">
                Upload a Question Image &amp; Teacher Audio in the left panel, or click{' '}
                <strong className="text-[#5A4BDA]">Load Sample Question</strong> to preview
                60fps stroke choreography.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Video Editor Timeline, Clip Inspector & Transport Bar */}
      <div className="border-t border-[#242429] bg-[#121215] px-4 py-2.5 flex flex-col gap-2 shrink-0">
        {/* Selected Clip Quick-Editor Strip */}
        {selectedClip && (
          <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-[#5A4BDA]/50 text-[11px]">
            <span className="font-mono text-[10px] uppercase font-semibold text-[#A59BFF]">
              {selectedClip.type}
            </span>
            <input
              type="text"
              value={selectedClip.text ?? selectedClip.label ?? ''}
              onChange={(e) => onUpdateAnnotation(selectedClip.id, { text: e.target.value })}
              placeholder="Clip text / equation"
              className="flex-1 min-w-[140px] px-2 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono text-[11px]"
            />
            <label className="flex items-center gap-1 text-zinc-400">
              <span>X</span>
              <input
                type="number"
                step={0.02}
                min={0}
                max={1}
                value={Number(
                  (selectedClip.norm_bbox
                    ? selectedClip.norm_bbox[0]
                    : selectedClip.norm_pos?.[0] ?? 0.08
                  ).toFixed(2)
                )}
                onChange={(e) => {
                  const nx = Number(e.target.value);
                  if (selectedClip.norm_bbox) {
                    onUpdateAnnotation(selectedClip.id, {
                      manualLayout: true,
                      norm_bbox: [
                        nx,
                        selectedClip.norm_bbox[1],
                        selectedClip.norm_bbox[2],
                        selectedClip.norm_bbox[3],
                      ],
                    });
                  } else {
                    onUpdateAnnotation(selectedClip.id, {
                      manualLayout: true,
                      norm_pos: [nx, selectedClip.norm_pos?.[1] ?? 0.5],
                    });
                  }
                }}
                className="w-14 px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
              />
            </label>
            <label className="flex items-center gap-1 text-zinc-400">
              <span>Y</span>
              <input
                type="number"
                step={0.02}
                min={0}
                max={1}
                value={Number(
                  (selectedClip.norm_bbox
                    ? selectedClip.norm_bbox[1]
                    : selectedClip.norm_pos?.[1] ?? 0.5
                  ).toFixed(2)
                )}
                onChange={(e) => {
                  const ny = Number(e.target.value);
                  if (selectedClip.norm_bbox) {
                    onUpdateAnnotation(selectedClip.id, {
                      manualLayout: true,
                      norm_bbox: [
                        selectedClip.norm_bbox[0],
                        ny,
                        selectedClip.norm_bbox[2],
                        selectedClip.norm_bbox[3],
                      ],
                    });
                  } else {
                    onUpdateAnnotation(selectedClip.id, {
                      manualLayout: true,
                      norm_pos: [selectedClip.norm_pos?.[0] ?? 0.08, ny],
                    });
                  }
                }}
                className="w-14 px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
              />
            </label>
            {selectedClip.norm_bbox && (
              <>
                <label className="flex items-center gap-1 text-zinc-400">
                  <span>W</span>
                  <input
                    type="number"
                    step={0.02}
                    min={0.04}
                    max={0.95}
                    value={Number(selectedClip.norm_bbox[2].toFixed(2))}
                    onChange={(e) => {
                      const nw = Number(e.target.value);
                      onUpdateAnnotation(selectedClip.id, {
                        manualLayout: true,
                        norm_bbox: [
                          selectedClip.norm_bbox![0],
                          selectedClip.norm_bbox![1],
                          nw,
                          selectedClip.norm_bbox![3],
                        ],
                      });
                    }}
                    className="w-14 px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                  />
                </label>
                <label className="flex items-center gap-1 text-zinc-400">
                  <span>H</span>
                  <input
                    type="number"
                    step={0.01}
                    min={0.03}
                    max={0.5}
                    value={Number(selectedClip.norm_bbox[3].toFixed(2))}
                    onChange={(e) => {
                      const nh = Number(e.target.value);
                      onUpdateAnnotation(selectedClip.id, {
                        manualLayout: true,
                        norm_bbox: [
                          selectedClip.norm_bbox![0],
                          selectedClip.norm_bbox![1],
                          selectedClip.norm_bbox![2],
                          nh,
                        ],
                      });
                    }}
                    className="w-14 px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                  />
                </label>
              </>
            )}
            <label className="flex items-center gap-1 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(selectedClip.is_correct)}
                onChange={(e) =>
                  onUpdateAnnotation(selectedClip.id, { is_correct: e.target.checked })
                }
              />
              <span>Green</span>
            </label>
            <label className="flex items-center gap-1 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(selectedClip.transient)}
                onChange={(e) =>
                  onUpdateAnnotation(selectedClip.id, { transient: e.target.checked })
                }
              />
              <span>Erase</span>
            </label>
            <button
              type="button"
              onClick={() => {
                onDeleteAnnotation(selectedClip.id);
                setSelectedClipId(null);
              }}
              className="p-1 rounded bg-red-500/15 hover:bg-red-500/30 text-red-400 cursor-pointer"
              title="Delete selected clip"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Interactive Scrollable Multi-Lane Video Editor Timeline */}
        <div className="overflow-x-auto pb-1">
          <div
            ref={timelineRef}
            onClick={handleTimelineClick}
            style={{ minWidth: `${Math.max(760, Math.round(durationSec * 36))}px` }}
            className="relative h-14 bg-[#09090B] border border-[#242429] rounded-lg cursor-pointer select-none"
          >
            {/* Progress Fill & Playhead */}
            <div
              className="absolute inset-y-0 left-0 bg-[#5A4BDA]/15 border-r-2 border-white z-10 pointer-events-none"
              style={{
                width: `${durationSec > 0 ? Math.min(100, (currentTimeSec / durationSec) * 100) : 0}%`,
              }}
            />

            {/* Draggable / Trimmable Clips on 2 Clean Lanes */}
            {plan?.annotations.map((ev) => {
              const leftPct = durationSec > 0 ? (ev.start_sec / durationSec) * 100 : 0;
              const widthPct =
                durationSec > 0
                  ? Math.max(1.8, ((ev.end_sec - ev.start_sec) / durationSec) * 100)
                  : 3;
              const color = EVENT_COLORS[ev.type] ?? '#5A4BDA';
              const isSel = selectedClipId === ev.id;
              const isTopLane =
                ev.type === 'highlight_box' ||
                ev.type === 'circle_term' ||
                ev.type === 'magnify_option';
              return (
                <div
                  key={ev.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedClipId(ev.id);
                    onSeek(ev.start_sec + 0.05);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setSelectedClipId(ev.id);
                    dragRef.current = {
                      id: ev.id,
                      mode: 'move',
                      startX: e.clientX,
                      origStart: ev.start_sec,
                      origEnd: ev.end_sec,
                    };
                  }}
                  title={`${ev.type}: ${ev.text || ev.label || ''} (${ev.start_sec}s - ${ev.end_sec}s) — drag to move, drag edges to trim`}
                  className={`absolute h-5 rounded flex items-center px-1.5 text-[9px] font-semibold text-white truncate cursor-grab active:cursor-grabbing ${
                    isSel ? 'ring-2 ring-white z-20' : 'opacity-90 hover:opacity-100'
                  }`}
                  style={{
                    top: isTopLane ? '4px' : '28px',
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    backgroundColor: color,
                  }}
                >
                  {/* Left Trim Handle */}
                  <span
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setSelectedClipId(ev.id);
                      dragRef.current = {
                        id: ev.id,
                        mode: 'trim-left',
                        startX: e.clientX,
                        origStart: ev.start_sec,
                        origEnd: ev.end_sec,
                      };
                    }}
                    className="absolute left-0 inset-y-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-l"
                  />
                  <span className="truncate drop-shadow-sm pointer-events-none">
                    {ev.text || ev.label || ev.type}
                  </span>
                  {/* Right Trim Handle */}
                  <span
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setSelectedClipId(ev.id);
                      dragRef.current = {
                        id: ev.id,
                        mode: 'trim-right',
                        startX: e.clientX,
                        origStart: ev.start_sec,
                        origEnd: ev.end_sec,
                      };
                    }}
                    className="absolute right-0 inset-y-0 w-1.5 cursor-ew-resize hover:bg-white/60 rounded-r"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Transport Controls Row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!plan}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] hover:bg-zinc-200 text-[#09090B] font-semibold text-xs disabled:opacity-40 cursor-pointer transition"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRestart}
              disabled={!plan}
              title="Restart"
              className="p-1.5 rounded-lg bg-[#1C1C22] hover:bg-[#27272A] border border-[#242429] text-zinc-300 disabled:opacity-40 cursor-pointer transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                const newId = onAddAnnotation('handwrite_text');
                if (newId) setSelectedClipId(newId);
              }}
              disabled={!plan}
              title="Add new handwritten annotation clip at playhead"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1C1C22] hover:bg-[#27272A] border border-[#242429] text-zinc-200 text-xs font-medium disabled:opacity-40 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5 text-[#A59BFF]" />
              <span className="hidden sm:inline">Add Clip</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const newId = onAddAnnotation('magnify_option');
                if (newId) setSelectedClipId(newId);
              }}
              disabled={!plan}
              title="Add a Magnify Option box at playhead — drag & resize it over any MCQ option"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5A4BDA]/20 hover:bg-[#5A4BDA]/35 border border-[#5A4BDA]/50 text-[#C4BFFF] text-xs font-medium disabled:opacity-40 cursor-pointer transition"
            >
              <ZoomIn className="w-3.5 h-3.5 text-[#A59BFF]" />
              <span className="hidden sm:inline">+ Magnify Option</span>
            </button>

            <span className="font-mono text-xs text-zinc-300 ml-1">
              {formatTime(currentTimeSec)}{' '}
              <span className="text-zinc-500">/ {formatTime(durationSec)}</span>
            </span>
          </div>

          {/* Legend + Speed Selector */}
          <div className="flex items-center gap-3">
            <div className="hidden lg:flex items-center gap-3 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#FACC15]" /> Highlight
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#3B82F6]" /> Step Write
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" /> Arrow/Circle
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" /> Answer Box
              </span>
            </div>

            <div className="flex items-center gap-1 bg-[#09090B] border border-[#242429] rounded-lg p-0.5">
              {[0.75, 1, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onPlaybackRateChange(rate)}
                  className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer transition ${
                    playbackRate === rate
                      ? 'bg-[#5A4BDA] text-white font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

