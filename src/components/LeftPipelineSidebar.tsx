'use client';

import React, { useState } from 'react';
import {
  ImagePlus,
  Mic,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Code2,
  Cpu,
  Layers,
  Loader2,
  TrendingUp,
  Wand2,
  BookmarkPlus,
  Pencil,
  Trash2,
  Check,
  RefreshCw,
} from 'lucide-react';
import {
  AnnotationEvent,
  AnnotationPlan,
  AudioAnalysis,
  EngineMode,
  HandwritingProfile,
  PipelineStepLog,
  StudentMetrics,
  WhitespaceAnalysis,
} from '@/types/scribe';
import { SAMPLE_PRESETS } from '@/lib/presets';
import { isSupportedAudioFile, isSupportedDocumentFile } from '@/lib/documentLoader';

interface LeftPipelineSidebarProps {
  engineMode: EngineMode;
  imageName: string;
  docPage: number;
  docPageCount: number;
  audioName: string;
  audioAnalysis: AudioAnalysis | null;
  isAudioRefined: boolean;
  isRefiningAudio: boolean;
  refinedAudioSummary: string | null;
  whitespace: WhitespaceAnalysis | null;
  plan: AnnotationPlan | null;
  currentTimeSec: number;
  durationSec: number;
  isGenerating: boolean;
  genProgress: number;
  genStage: string;
  pipelineSteps: PipelineStepLog[];
  availableModels: Array<{ id: string; displayName: string }>;
  geminiModel: string;
  onGeminiModelChange: (m: string) => void;
  onRefreshModels: () => void;
  statusMessage: string | null;
  studentMetrics: StudentMetrics;
  learningRate: number;
  epochs: number;
  mimicProfile: HandwritingProfile | null;
  isAnalyzingMimic: boolean;
  onUploadHandwritingSamples: (files: File[]) => void;
  onUploadImage: (file: File) => void;
  onChangeDocPage: (page: number) => void;
  onUploadAudio: (file: File) => void;
  onRefineAudio: () => void;
  onRevertAudio: () => void;
  onLoadPreset: (presetId: string) => void;
  onRunPipeline: () => void;
  onAddProjectToStudent: () => void;
  onLearningRateChange: (lr: number) => void;
  onEpochsChange: (ep: number) => void;
  onTrainNow: () => void;
  onSeekToEvent: (sec: number) => void;
  onUpdateAnnotation: (id: string, patch: Partial<AnnotationEvent>) => void;
  onDeleteAnnotation: (id: string) => void;
}

export function LeftPipelineSidebar({
  engineMode,
  imageName,
  docPage,
  docPageCount,
  audioName,
  audioAnalysis,
  isAudioRefined,
  isRefiningAudio,
  refinedAudioSummary,
  whitespace,
  plan,
  currentTimeSec,
  durationSec,
  isGenerating,
  genProgress,
  genStage,
  pipelineSteps,
  availableModels,
  geminiModel,
  onGeminiModelChange,
  onRefreshModels,
  statusMessage,
  studentMetrics,
  learningRate,
  epochs,
  mimicProfile,
  isAnalyzingMimic,
  onUploadHandwritingSamples,
  onUploadImage,
  onChangeDocPage,
  onUploadAudio,
  onRefineAudio,
  onRevertAudio,
  onLoadPreset,
  onRunPipeline,
  onAddProjectToStudent,
  onLearningRateChange,
  onEpochsChange,
  onTrainNow,
  onSeekToEvent,
  onUpdateAnnotation,
  onDeleteAnnotation,
}: LeftPipelineSidebarProps) {
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [showRawJson, setShowRawJson] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const handleDropImage = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f && isSupportedDocumentFile(f)) onUploadImage(f);
  };

  const handleDropAudio = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f && isSupportedAudioFile(f)) onUploadAudio(f);
  };

  const progressRatio = durationSec > 0 ? currentTimeSec / durationSec : 0;

  return (
    <aside className="w-full lg:w-[370px] xl:w-[400px] border-r border-[#242429] bg-[#0B0B0D] flex flex-col overflow-y-auto shrink-0">
      <div className="p-4 flex flex-col gap-4">
        {/* Quick Sample Presets */}
        <div className="bg-[#121215] border border-[#242429] rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              1-Click Demo Presets
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#5A4BDA]/20 text-[#A59BFF]">
              Instant Test
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SAMPLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onLoadPreset(preset.id)}
                className="text-left p-2 rounded-lg bg-[#18181D] hover:bg-[#202028] border border-[#27272A] hover:border-[#5A4BDA]/60 transition cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-white">
                  {preset.subject}
                </div>
                <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                  {preset.title.replace(`${preset.subject}: `, '')}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Inputs: Question Image + Teacher Audio */}
        <div className="grid grid-cols-1 gap-2.5">
          {/* Document / Image Uploader (PNG, JPG, WEBP, PDF, PPTX) */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropImage}
            className="p-3 rounded-xl bg-[#121215] hover:bg-[#16161B] border border-dashed border-[#2E2E36] hover:border-[#5A4BDA] transition"
          >
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="file"
                accept="image/*,.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadImage(f);
                }}
              />
              <div className="w-9 h-9 rounded-lg bg-[#1B1B22] border border-[#27272A] flex items-center justify-center shrink-0">
                <ImagePlus className="w-4 h-4 text-[#A59BFF]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-zinc-100 truncate">
                  {imageName || 'Drop Question (Image / PDF / PPTX)'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  PNG, JPG, WEBP, PDF, PPTX supported
                </div>
              </div>
            </label>
            {docPageCount > 1 && (
              <div className="mt-2 pt-2 border-t border-[#242429] flex items-center justify-between text-[11px] text-zinc-300">
                <span>
                  Page / Slide {docPage} of {docPageCount}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={docPage <= 1}
                    onClick={() => onChangeDocPage(docPage - 1)}
                    className="px-2 py-0.5 rounded bg-[#1C1C22] hover:bg-[#27272A] disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={docPage >= docPageCount}
                    onClick={() => onChangeDocPage(docPage + 1)}
                    className="px-2 py-0.5 rounded bg-[#1C1C22] hover:bg-[#27272A] disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Audio Uploader + Live Waveform */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropAudio}
            className="p-3 rounded-xl bg-[#121215] border border-dashed border-[#2E2E36] hover:border-[#5A4BDA] transition"
          >
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="file"
                accept="audio/*,.mp3,.mpeg,.mpga,.wav,.m4a,.mp4,.aac,.ogg,.opus,.flac,.webm"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadAudio(f);
                }}
              />
              <div className="w-9 h-9 rounded-lg bg-[#1B1B22] border border-[#27272A] flex items-center justify-center shrink-0">
                <Mic className="w-4 h-4 text-[#A59BFF]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-zinc-100 truncate">
                  {audioName || 'Drop Audio (MPEG / MP3 / WAV / M4A / OGG)'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {audioAnalysis
                    ? `${audioAnalysis.durationSec.toFixed(1)}s • ${audioAnalysis.segments.length} prosody segments`
                    : 'Annotations sync directly to spoken audio'}
                </div>
              </div>
            </label>

            {/* Live Waveform Visualizer */}
            {audioAnalysis && (
              <>
                <div className="mt-3 h-9 flex items-end gap-[2px] px-1 bg-[#09090B] rounded-lg border border-[#242429] py-1.5">
                  {audioAnalysis.waveform.map((amp, idx) => {
                    const barRatio = idx / audioAnalysis.waveform.length;
                    const active = barRatio <= progressRatio;
                    return (
                      <div
                        key={idx}
                        className="flex-1 rounded-full transition-colors"
                        style={{
                          height: `${Math.max(12, amp * 100)}%`,
                          backgroundColor: active ? '#5A4BDA' : '#27272A',
                        }}
                      />
                    );
                  })}
                </div>

                {/* Audio Refine Controls (Denoise + Voice Clarity + Normalize) */}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={isAudioRefined ? onRevertAudio : onRefineAudio}
                    disabled={isRefiningAudio}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition ${
                      isAudioRefined
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#18181D] hover:bg-[#22222A] border-[#2E2E36] text-zinc-200'
                    }`}
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>
                      {isRefiningAudio
                        ? 'Refining Audio...'
                        : isAudioRefined
                        ? 'Refined (Revert)'
                        : 'Refine Audio'}
                    </span>
                  </button>
                  {refinedAudioSummary && (
                    <span className="text-[10px] text-emerald-400 truncate">
                      {refinedAudioSummary}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Gemini Model Selector */}
        {engineMode !== 'student' && (
          <div className="bg-[#121215] border border-[#242429] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-400 shrink-0">
              Model:
            </span>
            <select
              value={geminiModel}
              onChange={(e) => onGeminiModelChange(e.target.value)}
              className="flex-1 min-w-0 bg-[#09090B] border border-[#2E2E36] rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-100 focus:outline-none focus:border-[#5A4BDA] cursor-pointer"
            >
              {availableModels.length > 0 ? (
                availableModels.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#121215]">
                    {m.id}
                  </option>
                ))
              ) : (
                <option value={geminiModel} className="bg-[#121215]">
                  {geminiModel}
                </option>
              )}
            </select>
            <button
              type="button"
              onClick={onRefreshModels}
              title="Refresh available models from your API key"
              className="p-1.5 rounded-lg bg-[#18181D] hover:bg-[#22222A] border border-[#2E2E36] text-zinc-300 cursor-pointer transition"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Run AI Choreography Button */}
        <button
          type="button"
          onClick={onRunPipeline}
          disabled={isGenerating || !whitespace}
          className="w-full py-2.5 px-4 rounded-xl bg-[#5A4BDA] hover:bg-[#4F40C9] disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer transition"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Processing {genProgress}%...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>
                Generate Annotations (
                {engineMode === 'teacher'
                  ? 'Gemini Teacher'
                  : engineMode === 'shadow'
                  ? 'Shadow Auto-Train'
                  : 'Local Student'}
                )
              </span>
            </>
          )}
        </button>

        {/* Live Staged Progress Bar */}
        {isGenerating && (
          <div className="bg-[#121215] border border-[#5A4BDA]/40 rounded-xl p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-200 font-medium truncate">{genStage}</span>
              <span className="font-mono text-[#A59BFF] font-semibold">{genProgress}%</span>
            </div>
            <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#5A4BDA] transition-all duration-300 ease-out"
                style={{ width: `${genProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Live Step-by-Step Timing & Diagnostics Box */}
        {pipelineSteps.length > 0 && (
          <div className="bg-[#121215] border border-[#242429] rounded-xl p-2.5 flex flex-col gap-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Live Pipeline Diagnostics
            </div>
            {pipelineSteps.map((step) => (
              <div
                key={step.id}
                className="flex items-center justify-between gap-2 text-[11px] bg-[#09090B] border border-[#242429] rounded-lg px-2 py-1"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      step.status === 'done'
                        ? 'bg-emerald-400'
                        : step.status === 'running'
                        ? 'bg-[#A59BFF] animate-pulse'
                        : step.status === 'error'
                        ? 'bg-red-400'
                        : 'bg-zinc-600'
                    }`}
                  />
                  <span className="text-zinc-200 truncate">{step.label}</span>
                </div>
                <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                  {step.detail ||
                    (step.elapsedMs !== undefined
                      ? `${(step.elapsedMs / 1000).toFixed(2)}s`
                      : step.status)}
                </span>
              </div>
            ))}
          </div>
        )}

        {statusMessage && (
          <div className="text-[11px] px-3 py-2 rounded-lg bg-[#16161A] border border-[#27272A] text-zinc-300">
            {statusMessage}
          </div>
        )}

        {/* Detected Whitespace Map Preview */}
        {whitespace && (
          <div className="bg-[#121215] border border-[#242429] rounded-xl p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Layers className="w-3.5 h-3.5 text-emerald-400" />
                <span>Whitespace Occupancy Map</span>
              </div>
              <span className="text-[10px] font-mono text-zinc-400">
                {whitespace.computeTimeMs}ms • {Math.round(whitespace.safeRatio * 100)}% free
              </span>
            </div>
            {whitespace.previewDataUrl && (
              <div className="rounded-lg overflow-hidden border border-[#242429] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={whitespace.previewDataUrl}
                  alt="Whitespace occupancy map"
                  className="w-full h-auto block"
                />
              </div>
            )}
            <div className="flex items-center justify-between text-[10px] text-zinc-400 mt-1.5">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-emerald-500/70" /> Safe solution zone
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-red-500/70" /> Occupied ink
              </span>
            </div>
          </div>
        )}

        {/* 5-Page Handwriting Style Mimic Cloner */}
        <div className="bg-[#121215] border border-[#242429] rounded-xl p-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-zinc-200">
              Handwriting Cloner (5 Pages)
            </span>
            {mimicProfile && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Active
              </span>
            )}
          </div>
          <label className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#18181D] hover:bg-[#22222A] border border-dashed border-[#2E2E36] hover:border-[#5A4BDA] text-[11px] text-zinc-200 cursor-pointer transition">
            <input
              type="file"
              multiple
              accept="image/*,.pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                if (list.length > 0) onUploadHandwritingSamples(list);
              }}
            />
            <span>
              {isAnalyzingMimic
                ? 'Analyzing 5-page handwriting...'
                : 'Upload 1–5 Handwriting Pages (Mimic)'}
            </span>
          </label>
          {mimicProfile ? (
            <div className="mt-1.5 text-[10px] font-mono text-[#A59BFF]">
              Cloned: {mimicProfile.summary}
            </div>
          ) : (
            <p className="mt-1.5 text-[10px] text-zinc-500">
              Extracts slant, stroke weight &amp; spacing while keeping output legible.
            </p>
          )}
        </div>

        {/* Student Model Training, Fine-Tuning & Persistent JSON Dataset */}
        <div className="bg-[#121215] border border-[#242429] rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Cpu className="w-3.5 h-3.5 text-[#A59BFF]" />
              <span>Local TF.js Student Model</span>
            </div>
            <button
              type="button"
              onClick={onTrainNow}
              disabled={studentMetrics.isTraining || studentMetrics.sampleCount === 0}
              className="text-[10px] font-semibold px-2 py-1 rounded-md bg-[#5A4BDA]/20 hover:bg-[#5A4BDA]/35 text-[#A59BFF] border border-[#5A4BDA]/40 disabled:opacity-40 cursor-pointer transition"
            >
              {studentMetrics.isTraining ? 'Fine-Tuning...' : 'Fine-Tune Now'}
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-2">
            <span>Dataset: {studentMetrics.sampleCount} projects</span>
            <span className="flex items-center gap-1 text-emerald-400 font-medium">
              <TrendingUp className="w-3 h-3" />
              {studentMetrics.spatialAccuracy}% Accuracy
            </span>
          </div>

          {/* Add Current Project to Student Model + Compact Fine-Tune Controls */}
          <div className="flex flex-col gap-2 mb-2">
            <button
              type="button"
              onClick={onAddProjectToStudent}
              disabled={!plan || !whitespace || !audioAnalysis}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-[#18181D] hover:bg-[#22222A] border border-[#2E2E36] text-[11px] font-medium text-zinc-200 disabled:opacity-40 cursor-pointer transition"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#A59BFF]" />
              <span>Add Project to Student JSON</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <label className="flex items-center justify-between bg-[#09090B] border border-[#242429] rounded-md px-2 py-1 text-zinc-400">
                <span>LR</span>
                <select
                  value={learningRate}
                  onChange={(e) => onLearningRateChange(Number(e.target.value))}
                  className="bg-transparent text-zinc-200 font-mono focus:outline-none cursor-pointer"
                >
                  <option value={0.001} className="bg-[#121215]">0.001</option>
                  <option value={0.004} className="bg-[#121215]">0.004</option>
                  <option value={0.01} className="bg-[#121215]">0.010</option>
                </select>
              </label>
              <label className="flex items-center justify-between bg-[#09090B] border border-[#242429] rounded-md px-2 py-1 text-zinc-400">
                <span>Epochs</span>
                <select
                  value={epochs}
                  onChange={(e) => onEpochsChange(Number(e.target.value))}
                  className="bg-transparent text-zinc-200 font-mono focus:outline-none cursor-pointer"
                >
                  <option value={10} className="bg-[#121215]">10</option>
                  <option value={20} className="bg-[#121215]">20</option>
                  <option value={40} className="bg-[#121215]">40</option>
                </select>
              </label>
            </div>
          </div>

          {studentMetrics.epochHistory.length > 1 ? (
            <div className="h-14 bg-[#09090B] border border-[#242429] rounded-lg p-1.5 flex items-end gap-1">
              {studentMetrics.epochHistory.map((ep) => (
                <div
                  key={ep.epoch}
                  title={`Epoch ${ep.epoch}: Loss ${ep.loss} • Acc ${ep.accuracy}%`}
                  className="flex-1 bg-[#5A4BDA] rounded-t-sm transition-all"
                  style={{ height: `${Math.max(15, ep.accuracy)}%` }}
                />
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500">
              Run Teacher or Shadow mode to log distillation samples, then train locally on WebGL/CPU.
            </p>
          )}
        </div>

        {/* Live JSON Stroke Choreography & Transcript Inspector */}
        <div className="bg-[#121215] border border-[#242429] rounded-xl overflow-hidden">
          <div className="px-3 py-2.5 flex items-center justify-between border-b border-[#242429]">
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              {inspectorOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
              )}
              <span>Stroke Choreography &amp; Transcript</span>
            </button>

            {plan && (
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#1C1C22] hover:bg-[#27272A] text-zinc-300 border border-[#2E2E36] cursor-pointer"
              >
                <Code2 className="w-3 h-3" />
                <span>{showRawJson ? 'Timeline' : 'JSON'}</span>
              </button>
            )}
          </div>

          {inspectorOpen && (
            <div className="p-3 max-h-80 overflow-y-auto">
              {!plan ? (
                <p className="text-[11px] text-zinc-500">
                  No choreography plan loaded yet.
                </p>
              ) : showRawJson ? (
                <pre className="text-[10px] font-mono text-zinc-300 whitespace-pre-wrap break-all leading-relaxed">
                  {JSON.stringify(plan, null, 2)}
                </pre>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="text-[11px] text-zinc-300 bg-[#09090B] p-2 rounded-lg border border-[#242429]">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-0.5">
                      Transcription
                    </span>
                    {plan.problem_transcription}
                  </div>

                  {plan.annotations.map((ev) => {
                    const isCurrent =
                      currentTimeSec >= ev.start_sec && currentTimeSec <= ev.end_sec;
                    const isEditing = editingId === ev.id;
                    const posX = ev.norm_bbox ? ev.norm_bbox[0] : ev.norm_pos?.[0] ?? 0.08;
                    const posY = ev.norm_bbox ? ev.norm_bbox[1] : ev.norm_pos?.[1] ?? 0.5;
                    return (
                      <div
                        key={ev.id}
                        className={`p-2 rounded-lg border transition ${
                          isCurrent
                            ? 'bg-[#5A4BDA]/20 border-[#5A4BDA]'
                            : 'bg-[#09090B] border-[#242429] hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-400">
                          <button
                            type="button"
                            onClick={() => onSeekToEvent(ev.start_sec)}
                            className="uppercase font-semibold text-[#A59BFF] cursor-pointer hover:underline"
                          >
                            {ev.type} ({ev.start_sec.toFixed(1)}s–{ev.end_sec.toFixed(1)}s)
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title={isEditing ? 'Done editing' : 'Edit annotation'}
                              onClick={() => setEditingId(isEditing ? null : ev.id)}
                              className="p-1 rounded hover:bg-zinc-800 text-zinc-300 cursor-pointer"
                            >
                              {isEditing ? <Check className="w-3 h-3 text-emerald-400" /> : <Pencil className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              title="Delete annotation"
                              onClick={() => onDeleteAnnotation(ev.id)}
                              className="p-1 rounded hover:bg-zinc-800 text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {!isEditing ? (
                          <div
                            onClick={() => onSeekToEvent(ev.start_sec)}
                            className="text-[11px] text-zinc-200 mt-0.5 truncate cursor-pointer"
                          >
                            {ev.text || ev.label || 'Visual stroke'}
                          </div>
                        ) : (
                          <div className="mt-2 flex flex-col gap-1.5 text-[10px]">
                            {(ev.text !== undefined ||
                              ev.type === 'handwrite_text' ||
                              ev.type === 'handwrite_equation' ||
                              ev.type === 'answer_box') && (
                              <input
                                type="text"
                                value={ev.text ?? ''}
                                onChange={(e) => onUpdateAnnotation(ev.id, { text: e.target.value })}
                                placeholder="Text / equation"
                                className="w-full px-2 py-1 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                              />
                            )}
                            <div className="grid grid-cols-4 gap-1">
                              <label className="flex flex-col text-zinc-400">
                                Start
                                <input
                                  type="number"
                                  step={0.1}
                                  value={ev.start_sec}
                                  onChange={(e) =>
                                    onUpdateAnnotation(ev.id, { start_sec: Number(e.target.value) })
                                  }
                                  className="px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                                />
                              </label>
                              <label className="flex flex-col text-zinc-400">
                                End
                                <input
                                  type="number"
                                  step={0.1}
                                  value={ev.end_sec}
                                  onChange={(e) =>
                                    onUpdateAnnotation(ev.id, { end_sec: Number(e.target.value) })
                                  }
                                  className="px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                                />
                              </label>
                              <label className="flex flex-col text-zinc-400">
                                X
                                <input
                                  type="number"
                                  step={0.02}
                                  min={0}
                                  max={1}
                                  value={Number(posX.toFixed(2))}
                                  onChange={(e) => {
                                    const nx = Number(e.target.value);
                                    if (ev.norm_bbox) {
                                      onUpdateAnnotation(ev.id, {
                                        norm_bbox: [nx, ev.norm_bbox[1], ev.norm_bbox[2], ev.norm_bbox[3]],
                                      });
                                    } else {
                                      onUpdateAnnotation(ev.id, { norm_pos: [nx, posY] });
                                    }
                                  }}
                                  className="px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                                />
                              </label>
                              <label className="flex flex-col text-zinc-400">
                                Y
                                <input
                                  type="number"
                                  step={0.02}
                                  min={0}
                                  max={1}
                                  value={Number(posY.toFixed(2))}
                                  onChange={(e) => {
                                    const ny = Number(e.target.value);
                                    if (ev.norm_bbox) {
                                      onUpdateAnnotation(ev.id, {
                                        norm_bbox: [ev.norm_bbox[0], ny, ev.norm_bbox[2], ev.norm_bbox[3]],
                                      });
                                    } else {
                                      onUpdateAnnotation(ev.id, { norm_pos: [posX, ny] });
                                    }
                                  }}
                                  className="px-1 py-0.5 rounded bg-[#121215] border border-[#2E2E36] text-zinc-100 font-mono"
                                />
                              </label>
                            </div>
                            <div className="flex items-center gap-3 pt-0.5 text-zinc-300">
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(ev.is_correct)}
                                  onChange={(e) =>
                                    onUpdateAnnotation(ev.id, { is_correct: e.target.checked })
                                  }
                                />
                                <span>Correct (Green)</span>
                              </label>
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(ev.transient)}
                                  onChange={(e) =>
                                    onUpdateAnnotation(ev.id, { transient: e.target.checked })
                                  }
                                />
                                <span>Auto-Erase</span>
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

