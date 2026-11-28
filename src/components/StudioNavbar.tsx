'use client';

import React from 'react';
import {
  Zap,
  Brain,
  Rocket,
  Database,
  Cloud,
  Download,
  RefreshCw,
  Settings,
  Loader2,
} from 'lucide-react';
import { EngineMode, StorageMode, StudentMetrics } from '@/types/scribe';

interface StudioNavbarProps {
  engineMode: EngineMode;
  onEngineModeChange: (mode: EngineMode) => void;
  studentMetrics: StudentMetrics;
  onTrainNow: () => void;
  storageMode: StorageMode;
  onStorageModeChange: (mode: StorageMode) => void;
  onOpenSettings: () => void;
  onExportVideo: () => void;
  isExporting: boolean;
  exportProgress: number;
  exportEtaSec?: number | null;
  hasPlan: boolean;
}

export function StudioNavbar({
  engineMode,
  onEngineModeChange,
  studentMetrics,
  onTrainNow,
  storageMode,
  onStorageModeChange,
  onOpenSettings,
  onExportVideo,
  isExporting,
  exportProgress,
  exportEtaSec,
  hasPlan,
}: StudioNavbarProps) {
  return (
    <header className="h-16 border-b border-[#242429] bg-[#09090B]/95 backdrop-blur px-4 flex items-center justify-between gap-3 shrink-0 z-20">
      {/* Brand Mark */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-full bg-[#FFFFFF] p-0.5 flex items-center justify-center shadow-sm shrink-0 border border-white/25 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/pw-logo.png"
            alt="PW-Scribe AI Logo"
            className="w-full h-full object-contain rounded-full"
          />
        </div>
        <div className="leading-tight hidden sm:block">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight text-[#FAFAFA]">
              PW-Scribe AI
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#5A4BDA]/20 text-[#A59BFF] border border-[#5A4BDA]/40">
              Studio v1
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate">
            Automated Lecture Annotation Engine
          </p>
        </div>
      </div>

      {/* Engine Mode Selector Pill */}
      <div className="flex items-center bg-[#121215] border border-[#242429] rounded-xl p-1 gap-1">
        <button
          type="button"
          onClick={() => onEngineModeChange('teacher')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            engineMode === 'teacher'
              ? 'bg-[#5A4BDA] text-white shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Teacher (Gemini)</span>
          <span className="md:hidden">Teacher</span>
        </button>

        <button
          type="button"
          onClick={() => onEngineModeChange('shadow')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            engineMode === 'shadow'
              ? 'bg-[#5A4BDA] text-white shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Shadow (Auto-Train)</span>
          <span className="md:hidden">Shadow</span>
        </button>

        <button
          type="button"
          onClick={() => onEngineModeChange('student')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            engineMode === 'student'
              ? 'bg-[#5A4BDA] text-white shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Rocket className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Student (Self-Learned Local)</span>
          <span className="md:hidden">Student</span>
        </button>
      </div>

      {/* Right Controls: Readiness Gauge + Storage + Export */}
      <div className="flex items-center gap-2.5">
        {/* Student Readiness Gauge */}
        <div className="hidden xl:flex items-center gap-2.5 bg-[#121215] border border-[#242429] rounded-xl px-3 py-1.5">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-zinc-200">
              {studentMetrics.sampleCount}/20 Samples Trained •{' '}
              <span className="text-[#A59BFF]">
                {studentMetrics.spatialAccuracy}% Spatial Accuracy
              </span>
            </span>
            <div className="w-44 h-1.5 bg-zinc-800 rounded-full overflow-hidden mt-1">
              <div
                className="h-full bg-[#5A4BDA] transition-all duration-500"
                style={{
                  width: `${Math.min(100, (studentMetrics.sampleCount / 20) * 100)}%`,
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onTrainNow}
            disabled={studentMetrics.isTraining || studentMetrics.sampleCount === 0}
            title="Train Student Model Now"
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1C1C22] hover:bg-[#27272A] border border-[#2E2E36] text-[11px] font-medium text-zinc-200 disabled:opacity-40 cursor-pointer transition"
          >
            <RefreshCw
              className={`w-3 h-3 ${studentMetrics.isTraining ? 'animate-spin text-[#A59BFF]' : ''}`}
            />
            <span>{studentMetrics.isTraining ? 'Training...' : 'Retrain Model'}</span>
          </button>
        </div>

        {/* Storage Toggle */}
        <button
          type="button"
          onClick={() =>
            onStorageModeChange(storageMode === 'local' ? 'firebase' : 'local')
          }
          title="Toggle Local IndexedDB vs Optional Firebase Sync"
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#121215] hover:bg-[#1A1A1F] border border-[#242429] text-xs text-zinc-300 cursor-pointer transition"
        >
          {storageMode === 'local' ? (
            <>
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden lg:inline">Local Device (IndexedDB)</span>
              <span className="lg:hidden">Local</span>
            </>
          ) : (
            <>
              <Cloud className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden lg:inline">Firebase Sync</span>
              <span className="lg:hidden">Cloud</span>
            </>
          )}
        </button>

        {/* Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          title="API Key & Firebase Settings"
          className="p-2 rounded-xl bg-[#121215] hover:bg-[#1A1A1F] border border-[#242429] text-zinc-300 cursor-pointer transition"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Export 1080p MP4 */}
        <button
          type="button"
          onClick={onExportVideo}
          disabled={!hasPlan || isExporting}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5A4BDA] hover:bg-[#4F40C9] disabled:opacity-40 text-white text-xs font-semibold shadow-sm cursor-pointer transition"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                Exporting {exportProgress}%
                {exportEtaSec ? ` • ~${exportEtaSec}s` : ''}
              </span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Export 1080p MP4</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}

