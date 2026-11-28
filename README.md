<div align="center">
  <img src="./public/pw-logo.png" alt="PW-Scribe AI Logo" width="110" />
  <h1>PW-Scribe AI — Automated Lecture Annotation Studio</h1>
  <p>
    An end-to-end, zero-bloat <strong>Automated Educational Annotation Studio</strong> built in the signature <strong>Physics Wallah (PW)</strong> monochrome aesthetic. It transforms static question slides (Image / PDF / PPTX) and teacher narration audio into 60fps hand-written, time-synced smartboard lecture videos—with a self-learning local neural model and 1-click 1080p MP4 export.
  </p>
</div>

---

## 1. End-to-End Workflow (How It Works)

1. **Multi-Format Input Ingestion**
   - **Question / Slide Input (`PNG`, `JPG`, `WEBP`, `GIF`, `SVG`, `PDF`, `PPTX`):**
     - Standard images are rasterized onto a clean white sheet.
     - **PDF** files are rendered client-side page-by-page using `pdfjs-dist` with a live `Prev / Next` page switcher.
     - **PPTX** decks are parsed client-side using `jszip` (extracting slide XML text + embedded media) and rendered cleanly onto a 1600×900 smartboard canvas.
   - **Teacher Narration Audio (`MP3`, `MPEG`, `WAV`, `M4A`, `MP4`, `AAC`, `OGG`, `OPUS`, `FLAC`, `WEBM`):**
     - Decoded in the browser via the **Web Audio API** (`AudioContext.decodeAudioData`) into a 96-bar waveform visualizer, 32 normalized prosody energy bins, and speech-cadence segments.
     - Optional **1-Click Audio Refiner** (`OfflineAudioContext` at 44.1kHz–48kHz) performs center-channel extraction (removing stereo echo/double-sound), an 85 Hz high-pass filter, 2.4 kHz + 6.5 kHz vocal clarity EQ, adaptive envelope de-echo suppression, and -1 dBFS peak normalization.

2. **Fast Whitespace & Collision Detection (`<15ms`)**
   - `analyzeWhitespace()` scans pixel luminance on an `OffscreenCanvas` to build a 24×24 binary occupancy grid (ink/diagrams vs. clean whitespace), detects maximal safe `whitespace_zones`, and renders a live green/red occupancy preview map in the left sidebar.

3. **Dual-Mode Intelligence & Self-Learning Pipeline**
   - **Teacher Mode (Cloud Multimodal):** Sends the compressed question image (768px JPEG, ~0.68 quality), compressed/trimmed audio (≤90s, 8kHz Mono WAV for large files), and detected whitespace zones to `/api/annotate` powered by **Google Gemini** via `@google/genai` with **streaming** (`generateContentStream`) for lower time-to-first-byte. The model is selected dynamically from your API key's available models via `/api/models`.
   - **Student Mode (Autonomous Local Neural Net):** Runs a lightweight **TensorFlow.js** (`@tensorflow/tfjs`) neural network (`180 → 128 → 64 → 10`) 100% locally in the browser (WebGL/CPU, zero API cost, offline-capable). It takes the 12×12 occupancy grid (144) + audio energy bins (32) + timing/prosody features (4) to predict pedagogical actions and safe whitespace coordinates.
   - **Shadow Mode (Active Learning — Default):** Runs Teacher and Student in parallel, computes **Student Confidence** and **IoU Spatial Alignment**, routes to Student when confidence ≥ 85% (otherwise Teacher), and automatically logs training samples.
   - **Persistent Project Dataset & Fine-Tuning:** Every Teacher/Shadow run—or any manually added project via **Add Project to Student JSON**—is saved both to **IndexedDB (Dexie.js)** and back to `data/student-dataset.json` via `/api/dataset`. You can incrementally fine-tune the Student weights (`indexeddb://pw-scribe-student-v1`) anytime with configurable Learning Rate (`0.001` / `0.004` / `0.010`) and Epochs (`10` / `20` / `40`).

4. **60fps Smartboard Rendering & Video-Editor Timeline**
   - **Handwriting & Math Engine (`strokeRenderer.ts`):**
     - Supports 5 font styles: `Kalam`, `Caveat`, `Patrick Hand`, `Classic Vector Hershey`, `Clean Sans`.
     - **5-Page Handwriting Cloner (Mimic Mode):** Upload 5 pages of your own handwriting samples. `analyzeHandwritingSamples()` extracts slant angle, stroke weight, and letter spacing → produces a `HandwritingProfile` persisted to `localStorage`. Activates **Mimic font** mode that applies your personal slant/weight/spacing transforms at render time.
     - Renders traditional square roots (`sqrt(...)` / `√(...)`) with a hand-drawn radical symbol + vinculum overbar, plus raised superscripts (`^2`, `²`, `³`).
     - **Spoken-order math:** `sqrt(...)` = "under root first, then digits"; `post_sqrt(...)` = "digits first, then under root". Gemini outputs the correct form based on how the teacher speaks.
     - Automatic anti-congestion vertical spacing and auto-width scaling prevent text overlap.
     - **Pen nib tracking:** For CSS fonts (Kalam/Caveat/Patrick/Sans/Mimic), the pen nib uses smooth wave-based vertical interpolation over the character's advance width — matching the actual rendered glyph shape rather than Hershey vector data.
     - **Option Magnification (`magnify_option`):** Magnifies MCQ options *only while spoken about* (adjustable `1.00x–1.50x` Zoom slider), and keeps the correct option (`is_correct: true`) enlarged and highlighted in green with a checkmark badge.
     - **Transient Scratchpad Notes (`transient: true`):** Side-notes / hypotheticals appear in a dashed amber pill while spoken and automatically erase afterwards for board clarity.
     - **3-Phase Final Answer Box (`answer_box`):** Writes the answer text first → draws the green box around it → fills the box with translucent green.
     - **Pen Pointer:** Choose from `PW Stylus`, `Gold Fountain`, `White Pencil`, `Marker`, or upload your own custom pen icon (`PNG/SVG/WEBP`); the pen traces the correct character shape at the active nib tip.
   - **Canvas Drag-to-Move/Resize:** Click any annotation directly on the canvas to select it; drag it to move (`norm_pos` / `norm_bbox` updated live); drag the bottom-right corner handle to resize (`norm_bbox` W/H updated live).
   - **Fullscreen Button:** Expand the smartboard to true fullscreen via the stage toolbar (`requestFullscreen()`).
   - **Video-Editor Timeline:** Click clips to select, drag clips to shift timing, drag left/right handles to trim `start_sec`/`end_sec`, edit text/coordinates inline, or add/delete clips. Two-lane scrollable timeline (highlight lane top, writing lane bottom).

5. **Live Pipeline Diagnostics**
   - **Progress bar + stage label:** Shows exactly which pipeline step is running (Compress → Student → Gemini → Align) with elapsed time per step.
   - **Diagnostics box:** Per-step status dots (`🟡 running` / `✅ done` / `❌ error`) with millisecond timing, so you can see instantly where latency is coming from.
   - **In-flight Gemini timer:** Shows how many seconds the Gemini API call has been running while streaming.
   - **Dynamic model selector:** Populated from `/api/models` (live from your Gemini API key). Flash-lite/Flash models sorted first. Refresh button to re-fetch. The recommended model is pre-selected automatically.

6. **1-Click Client-Side 1080p MP4 Export**
   - Renders every frame at `1920×1080` 30fps directly in the browser and encodes H.264 video + AAC audio using **WebCodecs (`VideoEncoder` / `AudioEncoder`) + `mp4-muxer`** (with automatic `MediaRecorder` `.webm` fallback), downloading `pw-scribe-lecture-1080p-*.mp4` locally with zero server FFmpeg bottleneck.
   - **Cached background optimisation:** Pre-renders static sheet + question image once into an `HTMLCanvasElement`, then blits it at every frame via `drawImage()` (no re-paint of static content).
   - **Live ETA:** Export progress bar shows estimated seconds remaining.

---

## 2. Speed Optimisations

The main bottleneck is Gemini API latency. Every possible optimisation has been applied:

| Optimisation | Detail |
|:---|:---|
| **Streaming response** | `generateContentStream` returns chunks immediately; we accumulate and parse once done — eliminates buffering delay |
| **Compressed image** | JPEG 768px wide, 0.68 quality — ~15–25× smaller than original PNG |
| **Compressed audio** | Pre-compressed (MP3/M4A/AAC/OGG/WEBM) passed directly; large WAV → 8kHz Mono WAV; audio hard-trimmed to max 90s |
| **Zero thinking budget** | `thinkingConfig: { thinkingBudget: 0 }` — skips chain-of-thought reasoning for faster JSON output |
| **Low temperature** | `temperature: 0.1` — deterministic output, no token waste on creative variation |
| **Compact token budget** | `maxOutputTokens: 900` — sufficient for ~12 annotations; Gemini terminates sooner |
| **In-memory cache** | `planCacheRef` keyed on `model + fingerprint(image, audio)` — identical inputs return instantly (<5ms) |
| **Parallel compression** | Image + Audio compressed simultaneously before API call |
| **Fallback retry** | If `thinkingBudget: 0` fails, automatically retries without it (some model versions require it absent) |

---

## 3. Tech Stack, Services & Why Each Was Chosen

| Component / Service | Technology Used | Why It Was Chosen |
| :--- | :--- | :--- |
| **App Framework** | **Next.js 15 (App Router) + React 19 + TypeScript** | Unified SSR/CSR frontend + lightweight API routes with strict type safety. |
| **Styling & Design System** | **Tailwind CSS v4 + Lucide Icons** | Rapid, zero-bloat implementation of the PW Obsidian (`#09090B`), Elevated Card (`#121215`), White Sheet (`#FFFFFF`), and Indigo (`#5A4BDA`) aesthetic. |
| **Teacher Multimodal AI** | **Google GenAI SDK (`@google/genai`) — `gemini-3.8-flash` (streaming)** | Native multimodal audio + image understanding in a single streaming call with structured JSON output, enabling accurate audio-to-stroke timestamping. |
| **Local Self-Learning AI** | **TensorFlow.js (`@tensorflow/tfjs`)** | Trains and infers 100% client-side on the user's GPU/WebGL with zero Python backend required, persisting weights in IndexedDB. |
| **Local & Cloud Storage** | **Dexie.js (IndexedDB) + `data/student-dataset.json` + Optional Firebase Firestore** | Instant zero-config local persistence in browser + project JSON file on disk, with optional Firebase Spark cloud backup. |
| **Document Parsing** | **`pdfjs-dist` & `jszip`** | Enables client-side PDF page rendering and PPTX slide extraction without server-side LibreOffice/Poppler dependencies. |
| **Audio Processing** | **Web Audio API (`AudioContext` + `OfflineAudioContext`)** | Zero-dependency waveform analysis, prosody segmentation, and 44.1kHz de-echo/EQ/normalization directly in the browser. |
| **Video Muxing & Export** | **WebCodecs API + `mp4-muxer`** | Hardware-accelerated 1080p 30fps H.264 + AAC `.mp4` generation on the client, avoiding server timeouts and cloud storage costs. |

---

## 4. Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── annotate/route.ts      # Gemini multimodal streaming Teacher endpoint (thinkingBudget: 0, 900 tokens)
│   │   ├── models/route.ts        # Dynamic model list from user's Gemini API key (v1beta)
│   │   └── dataset/route.ts       # Persistent JSON dataset read/write (data/student-dataset.json)
│   ├── globals.css                # PW Obsidian dark theme & custom scrollbars
│   ├── layout.tsx                 # Metadata & Google Fonts (Geist, Kalam, Caveat, Patrick Hand)
│   └── page.tsx                   # 3-zone Studio orchestrator & state management
├── components/
│   ├── StudioNavbar.tsx           # Brand mark, Engine Mode pill, Readiness gauge, Export CTA + ETA
│   ├── LeftPipelineSidebar.tsx    # Presets, Uploaders, Waveform, Refiner, Whitespace map, Mimic Cloner,
│   │                              #   Dynamic Model Selector, Live Pipeline Diagnostics, Student trainer, Inspector
│   └── SmartboardStage.tsx        # 60fps Smartboard canvas, Font/Pen/Zoom bar, Fullscreen, Video-Editor timeline
├── lib/
│   ├── audioFeatures.ts           # Waveform, 32 energy bins, prosody segments, duration alignment
│   ├── audioRefiner.ts            # 44.1kHz center-channel de-echo, HPF, EQ, normalization
│   ├── documentLoader.ts          # Image, PDF (pdfjs-dist), PPTX (jszip) & audio MIME normalizer
│   ├── fastPayload.ts             # Image compression (768px JPEG), audio compression/trim (≤90s, 8kHz), fingerprint cache key
│   ├── handwritingMimic.ts        # 5-page handwriting style analyzer → HandwritingProfile (slant/weight/spacing)
│   ├── hersheyGlyphs.ts           # Vector polyline glyph strokes (Classic font only)
│   ├── presets.ts                 # Built-in Physics & Math 1-click demo presets
│   ├── storage.ts                 # Dexie.js IndexedDB + /api/dataset + optional Firebase sync
│   ├── strokeRenderer.ts          # 60fps handwriting, CSS font nib tracking, sqrt radicals,
│   │                              #   magnify_option, 3-phase answer_box, pen pointer, selection overlay
│   ├── studentModel.ts            # TensorFlow.js neural model training, fine-tuning & inference
│   └── videoExporter.ts           # 1080p 30fps WebCodecs + mp4-muxer + cachedBackground optimisation
└── types/
    └── scribe.ts                  # Strict AnnotationPlan, HandwritingFont, HandwritingProfile, PipelineStepLog & all studio TypeScript interfaces
```

---

## 5. Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure Gemini API Key (for Teacher & Shadow modes):**
   Create a `.env.local` file in the project root (or enter your key in the Studio **Settings** gear icon):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser. You can test immediately using the **1-Click Demo Presets** (`Physics` / `Mathematics`) or upload your own Question (Image/PDF/PPTX) and Teacher Audio.

4. **Build for production:**
   ```bash
   npm run build && npm start
   ```

---

## 6. Key Features at a Glance

| Feature | Description |
|:---|:---|
| 🎓 **Spoken-order math** | `sqrt(x+y)` = radical first; `post_sqrt(x+y)` = digits first. Gemini picks the right one from how the teacher speaks. |
| ✍️ **Handwriting Cloner** | Upload 5 pages of handwriting → clones your personal slant, weight, and spacing. |
| 🖊️ **CSS font nib tracking** | Pen nib correctly traces Kalam/Caveat/Patrick glyph shapes (not Hershey vectors). |
| 🔍 **Canvas drag-to-move** | Drag any annotation directly on the canvas to reposition; drag corner to resize. |
| ⛶ **Fullscreen** | One-click fullscreen for the smartboard stage. |
| ⚡ **Streaming Gemini** | `generateContentStream` returns chunks immediately — faster time-to-completion. |
| 🗃️ **Instant replay cache** | Same image+audio returns in <5ms from in-memory plan cache. |
| 🎞️ **1080p MP4 export** | 30fps H.264+AAC via WebCodecs, with live ETA and cached background blitting. |
| 📊 **Live diagnostics** | Per-step pipeline timing (Compress → Student → Gemini → Align) with status dots and elapsed ms. |
| 🤖 **Dynamic model picker** | Fetches your API key's real available models; flash-lite/flash sorted first. |
