# Engineering — Performance

> **Purpose:** budgets, techniques, and the stress-test procedure.
> **Requirements:** NFR-PERF-01. **Rule:** measure, do not guess. Record numbers in handoffs.

## 1. Budgets (must-haves)

| Metric | Budget | Measured how |
|---|---|---|
| Dashboard first paint (1,000 items) | **< 1.5 s** | Lighthouse (Session 2) + manual timing on mid-range laptop |
| Search (FTS + filters) | **< 100 ms** (p95, 1,000 items) | Integration test timing (Session 1) |
| Video analysis (1-min 1080p) | **< 30 s** | Timed fixture analysis (Session 1), formal test Session 3 |
| MCP tool call (reads) | **< 200 ms** (excl. image bytes) | Integration test timing |
| Upload response (excl. transfer) | **< 500 ms** (write + DB + enqueue) | Integration test timing |
| Animation frame rate | **60 fps** mid-range laptop | Manual + Lighthouse (Session 2) |

## 2. Techniques (implement these; do not rediscover them)

- **Thumbnails generated once, cached on disk** (MEDIA_ANALYSIS_PIPELINE.md §6). Reads serve
  files directly — never re-run ffmpeg/sharp on read. Grid images use `srcset` (320/640/1280).
- **Pagination everywhere** (limit default 20, max 100). No endpoint returns unbounded lists.
- **Virtualised lists** for 5,000+ items (windowing by rows). Masonry virtualisation: window
  by column-rows; document the approach in the Session 2 handoff.
- **SQLite:** WAL mode, `busy_timeout=5000`, indexes per DATA_MODEL.md, `EXPLAIN QUERY PLAN`
  on search queries during development. Keep transactions short; never hold one across `await`.
- **FTS5** for search (not LIKE scans). Sanitised MATCH + LIKE fallback only on invalid syntax.
- **SSE:** throttled progress events (≤ 1/s per job); payloads are IDs only (client refetches).
- **Frontend:** code-split routes (React.lazy), lazy thumbnails (`loading="lazy"`),
  `content-visibility: auto` for off-screen cards, transform/opacity-only animations.
- **Analysis:** single worker FIFO (predictable CPU); ffmpeg `-threads 2` max; frame extraction
  via `-ss` before `-i` where possible (fast seek); contact sheet ≤ 1600 px.

## 3. Stress test (Session 3 — formal procedure)

1. Generate 5,000 fixture items (script: small images + sidecars + DB rows; no real videos needed
   for UI/search stress). Place in a temp `homeDir`.
2. Measure: first paint (Lighthouse), search p95 (100 queries), folder-tree render, scroll FPS.
3. Measure: 1-min 1080p fixture video analysis time (3 runs, report median).
4. Record all numbers in `docs/SESSION_3_HANDOFF.md` vs the budgets above. Any miss becomes
   a known issue with an optimisation plan — never silently accept it.

## 4. Anti-patterns (do not do these)

- Loading all items into memory / rendering all cards at once.
- Re-generating thumbnails or re-running analysis on every page load.
- Holding SQLite transactions across network/process work.
- Serving originals in grids; autoplaying video with sound.
- Unthrottled SSE progress (one event per ffmpeg line).
