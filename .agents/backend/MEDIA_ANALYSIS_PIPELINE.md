# Backend — Media Analysis Pipeline (no AI)

> **Purpose:** deterministic media analysis with ffmpeg/sharp/pdfjs. No AI model is
> involved in v1 (PRD §2 non-goal). **Read with:** `MEDIA_INGESTION.md`, `DATA_MODEL.md`.
> **Requirements:** FR-ANALYSIS-01…05, NFR-PERF-01, NFR-REL-01.

## 1. Job queue (`src/analysis/queue.ts`)

- **Persisted jobs** in `analysis_jobs` (pending → running → done/failed). On startup,
  `running` jobs from a crashed process are reset to `pending` (crash recovery).
- **Worker:** single FIFO worker (concurrency 1; images MAY run at 2 — keep it simple:
  one worker, sequential). Each job: `attempts++`, run analyser by `kind`, write artefacts,
  update `items` + `item_frames`, emit SSE. On failure: `attempts < 3` → requeue with
  backoff (5 s, 30 s); else `failed` + `analysis_error` + SSE `analysis.failed`.
- **Progress:** `analysis.progress` SSE (throttled) for long videos; `analysis.started` /
  `analysis.completed` / `analysis.failed` always. The dashboard card shows shimmer while
  `analysis_status` is `pending`/`running` (FR-INGEST-05).
- **Retry:** `POST /api/items/:id/retry-analysis` re-enqueues (resets attempts).
  `409` if already running. Retry MUST be idempotent (overwrite artefacts atomically).
- **Timeouts:** video analysis 5 min/job, image 60 s, PDF 60 s. Timeout → failure path
  (never a hung worker). ffmpeg/ffprobe spawned with `timeout` + `killSignal`.

## 2. Video analysis (`src/analysis/video.ts`) — FR-ANALYSIS-01

All commands use binary paths from `ffmpeg-static` / `ffprobe-static` (never PATH lookup).
Argv arrays only (no shell). Output to `<file>.analysis/` (atomic temp+rename per file).

1. **Metadata (ffprobe):** `ffprobe -v error -show_streams -show_format -of json <file>` →
   `durationSec`, `width`, `height`, `fps` (from `avg_frame_rate`, e.g. `30000/1001` → 29.97).
   Store in `items` + `analysis.json`.
2. **Scene cuts:** `ffmpeg -i <file> -filter:v "select='gt(scene,0.3)',showinfo" -f null -`
   Parse `showinfo` timestamps → `sceneTimestamps[]`. (Threshold `0.3` is the PRD value —
   do not tune it without recording the change + re-testing fixtures.)
3. **Key frames (up to 12):** scene-cut timestamps first; if fewer than 12, fill with
   evenly-spaced timestamps across the duration. Extract each:
   `ffmpeg -ss <t> -i <file> -frames:v 1 -q:v 3 frames/frame-NNN.jpg`.
   Insert `item_frames` rows (`is_scene_cut` = 1 for scene frames, 0 for fill).
4. **Poster thumbnail:** first scene-cut frame (or frame at 10% duration if none) →
   `thumb.jpg` (max 640 px wide, JPEG q80 via ffmpeg or sharp).
5. **Contact sheet:** tile the ≤12 frames into one grid image with timestamps burned in
   (ffmpeg `tile` filter or sharp composite + text overlay). Target ≤ 1600 px wide so a
   vision model can read it in one image. This is the **primary vision fallback** for
   models that cannot play video (PRD §8.5) — do not skip it.
6. **Dominant colors:** from the poster (sharp, §3) → `items.dominant_colors`.

**Fixture test:** committed sample video (≤ 5 s, 320×180) MUST yield: metadata, ≥1 frame,
contact sheet, colors. A corrupt/unsupported video MUST yield `analysis_status=failed`
with the item still saved (FR-ANALYSIS-04).

## 3. Image / GIF analysis (`src/analysis/image.ts`) — FR-ANALYSIS-02

- `sharp(file).metadata()` → `width`, `height`, `format`. Aspect ratio derived by clients.
- **Thumbnail:** `sharp(file).resize({ width: 640, withoutEnlargement: true }).jpeg({ quality: 80 })` → `thumb.jpg`.
- **Dominant colors (5):** `sharp(file).resize(100, 100).raw().toBuffer()` → quantise to
  5 clusters (simple k-means or median-cut, ~40 lines — no extra dep) → hex array sorted
  by prominence. Store in `items.dominant_colors` + `analysis.json`.
- **GIF:** first frame only (`sharp(file, { pages: 1 })`); thumbnail + colors from frame 1.
  Never animate thumbnails in v1 (perf + scope).

## 4. PDF analysis (`src/analysis/pdf.ts`) — FR-ANALYSIS-03 (best effort)

- `pdfjs-dist` (Node build): `getDocument({ data })` → `numPages` → `pageCount`.
- Render page 1 at scale 1.5 → PNG → `thumb.jpg` (via sharp resize). 
- **Any failure is non-fatal:** item saved with `analysis_status=failed` + retry button.
  PDFs are best-effort by design — do not block the pipeline on them.

## 5. Notes (md/txt)

No analysis. `analysis_status='done'` immediately on ingest. No artefacts.

## 6. Caching, storage, performance

- Artefacts are generated **once** and cached on disk (NFR-PERF-01). Reads serve files
  directly; never re-run ffmpeg/sharp on read.
- `analysis.json` is the machine-readable cache; DB columns are the queryable mirror.
  On conflict, files win (rescan rebuilds DB from files).
- **Budgets:** 1-min 1080p video < 30 s on a normal laptop (NFR-PERF-01). If exceeded,
  optimise in this order: (1) fewer/cheaper frames, (2) faster scene filter, (3) concurrency.
  Record timings in the handoff. Session 3 runs the formal stress test.
- **Disk hygiene:** `frames/` capped at 12 files; thumbnails ≤ 640 px; contact sheet ≤ 1600 px.
  A 2 GB video MUST NOT produce gigabytes of artefacts.
