export type EngineMode = 'teacher' | 'shadow' | 'student';
export type PenStyle = 'fountain' | 'marker' | 'chalk';
export type PenPointerId = 'pw-stylus' | 'fountain-nib' | 'apple-pencil' | 'highlighter' | 'custom';
export type HandwritingFont = 'hershey' | 'caveat' | 'kalam' | 'patrick' | 'sans' | 'mimic';

export interface HandwritingProfile {
  sampleCount: number;
  slantDeg: number; // -8 to +12 degrees
  strokeWeight: number; // 0.85 to 1.4
  letterSpacing: number; // 0.94 to 1.15
  baselineWave: number; // 0.2 to 1.0
  baseFont: 'kalam' | 'caveat' | 'patrick' | 'hershey';
  summary: string;
}
export type SheetGrid = 'none' | 'ruled' | 'dots';
export type StorageMode = 'local' | 'firebase';

export type AnnotationType =
  | 'highlight_box'
  | 'circle_term'
  | 'magnify_option'
  | 'handwrite_text'
  | 'handwrite_equation'
  | 'draw_arrow'
  | 'answer_box';

export interface WhitespaceZone {
  id: string;
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  w: number; // normalized [0..1]
  h: number; // normalized [0..1]
}

export interface AnnotationEvent {
  id: string;
  start_sec: number;
  end_sec: number;
  type: AnnotationType;
  label?: string;
  text?: string;
  norm_bbox?: [number, number, number, number]; // [x, y, w, h]
  norm_pos?: [number, number]; // [x, y]
  from_norm?: [number, number]; // [x, y]
  to_norm?: [number, number]; // [x, y]
  font_scale?: number;
  color: string;
  stroke_style?: 'marker_sweep' | 'pen' | 'dashed';
  is_heading?: boolean;
  is_correct?: boolean;
  transient?: boolean;
  persistent?: boolean;
  manualLayout?: boolean;
  confidence?: number;
}

export interface AnnotationPlan {
  problem_transcription: string;
  solved_steps_summary: string[];
  whitespace_zones: WhitespaceZone[];
  annotations: AnnotationEvent[];
}

export interface WhitespaceAnalysis {
  cols: number;
  rows: number;
  occupancy: number[]; // 0 = safe whitespace, 1 = occupied ink
  zones: WhitespaceZone[];
  previewDataUrl: string;
  safeRatio: number;
  computeTimeMs: number;
}

export interface AudioSegment {
  start_sec: number;
  end_sec: number;
  energy: number;
}

export interface AudioAnalysis {
  durationSec: number;
  waveform: number[]; // 96 normalized amplitude bars
  energyBins: number[]; // 32 normalized energy bins for TF.js
  segments: AudioSegment[];
}

export interface TrainingSample {
  id?: number;
  createdAt: number;
  presetOrFileName: string;
  durationSec: number;
  gridOccupancy: number[]; // flattened 12x12 = 144 floats
  audioEnergyBins: number[]; // 32 floats
  plan: AnnotationPlan;
  syncedToFirebase?: boolean;
}

export interface TrainingEpochLog {
  epoch: number;
  loss: number;
  accuracy: number;
}

export interface StudentMetrics {
  sampleCount: number;
  spatialAccuracy: number; // 0..100
  isTrained: boolean;
  isTraining: boolean;
  lastTrainedAt?: number;
  epochHistory: TrainingEpochLog[];
}

export interface ShadowComparison {
  studentConfidence: number; // 0..100
  iouAlignment: number; // 0..100
  activeSource: 'teacher' | 'student';
  teacherLatencyMs: number;
  studentLatencyMs: number;
}

export interface PipelineStepLog {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'error';
  detail?: string;
  elapsedMs?: number;
}

