# Architecture — Inspiring Agent MCP

> **Purpose:** how the system fits together, where the boundaries are, and what happens
> when things fail. Read with `TECH_STACK.md` (what) and `DIRECTORY_STRUCTURE.md` (where).
> **Rule:** if your change crosses a boundary below, update this doc + the handoff.

## 1. System at a glance

```text
┌─────────────────────────────────────────────────────────────────┐
│  User's machine (local only)                                    │
│                                                                 │
│   Browser ──HTTP──▶  Fastify server 127.0.0.1:4747              │
│   (dashboard)        ├─ REST API  /api/*        (dashboard)     │
│                      ├─ SSE       /api/events    (live feed)     │
│                      ├─ MCP       /mcp           (agents, HTTP)  │
│                      ├─ Static    /              (web/dist)      │
│                      └─ Files     /files/*       (thumbs/frames) │
│                                                                 │
│   OpenCode / Claude Code / Cursor ──HTTP──▶ /mcp                │
│   OpenCode / Claude Code (stdio-only) ──stdio──▶ bridge ──HTTP──▶ /mcp
│                                                                 │
│   Server process ──▶ core/ ──▶ db/ (SQLite) + filesystem        │
│                  ──▶ analysis/ (ffmpeg/sharp, job queue)        │
│                  ──▶ ingest/ (upload + yt-dlp module)           │
│                                                                 │
│   ~/InspiringAgent/  library/ inbox/ index.db backups/ tools/   │
└─────────────────────────────────────────────────────────────────┘
        │ only outbound network: user-triggered yt-dlp download
        ▼
   X / YouTube (link ingestion only)
```

**One server owns the library.** The stdio bridge (`--stdio`) is a thin client: it checks
whether the server is already listening on 4747; if not, it spawns the server as a child
process; then it proxies stdio ↔ HTTP MCP. It never opens the database directly.
This is the PRD §3 decision — do not change it without owner approval.

## 2. Module boundaries (what may talk to what)

| Module | Responsibility | May depend on | Must NOT depend on |
|---|---|---|---|
| `server/` | HTTP lifecycle, routing, SSE, static, Origin/Host guard, logging | `core/`, `mcp/`, `ingest/`, `analysis/` (queue API) | React, yt-dlp internals |
| `mcp/` | Tool/resource/prompt registration, MCP transport, agent permissions | `core/` (only) | `server/` internals, `ingest/` internals |
| `core/` | Folders, items, moodboards, taste inheritance, search, usage, trash, backup, rescan | `db/`, filesystem helpers | Fastify, MCP SDK, ffmpeg, React |
| `db/` | SQLite schema, migrations, repositories, FTS | `better-sqlite3` | Everything else (no upward deps) |
| `analysis/` | Job queue, ffmpeg/sharp/pdf work, `analysis.json` | `core/` (write results), `db/` | Fastify, MCP, React |
| `ingest/` | Upload handling, validation, link download (yt-dlp module) | `core/`, `analysis/` (enqueue) | MCP, React |
| `web/` (React) | Dashboard UI only; talks to REST + SSE | REST API contract | Node, SQLite, ffmpeg |
| `cli.ts` | Arg parsing, config, startup, port check, shutdown | `server/`, `core/` | React |

**Why this matters for weaker models:** `core/` and `mcp/` are pure logic with no HTTP
or process dependencies, so they are unit-testable without starting a server.
`analysis/` and `ingest/` are the only modules that spawn processes (ffmpeg, yt-dlp).
The React app never touches the filesystem or database directly.

## 3. Data flow — the five critical lifecycles

### 3.1 Upload → analysis → live update
1. Browser POSTs multipart to `/api/upload` (per-file progress via XHR/fetch upload events).
2. `ingest/` validates type/size/name, writes file atomically (temp + rename), writes
   `item.json` sidecar, inserts DB row (`analysis_status=pending`), enqueues analysis job.
3. Upload response returns immediately with the item (analysis still pending).
4. `analysis/` worker processes the job, writes artefacts to `<file>.analysis/`, updates DB.
5. Server emits SSE events (`item.updated`, `analysis.completed`) → dashboard updates the card
   (shimmer → frames pop in). See `backend/MEDIA_ANALYSIS_PIPELINE.md`.

### 3.2 Agent reads taste + references (the central story)
1. Agent calls `get_taste_profile` → server reads root `taste.md` + folder tree with counts.
2. Agent calls `get_folder("Launch Videos/SaaS")` → server walks root→parent→child,
   concatenates labelled `taste.md` sections, returns item summaries.
3. Agent calls `get_item` / `get_item_image` → metadata + absolute paths + image content block.
4. Each `get_item`/`get_item_image` writes a `usage_log` row (agent name from MCP client info).
5. Agent calls `log_usage` with purpose. Dashboard Activity feed shows each step live (SSE).

### 3.3 Agent saves → Inbox → approval
1. Agent calls `save_item` (file path, text note, or URL) → `core/` creates item with
   `status=inbox`, `created_by=agent`, `agent_name=<client>`.
2. SSE `inbox.received` → sidebar badge pulses; mascot happy-hops (Session 2).
3. User approves in Inbox (choose folder) → `status=approved`, file moved into that folder.
   Or edits/deletes. Bulk actions supported. Auto-approve (default OFF) skips step 3
   into a configured folder.

### 3.4 Link ingestion (Session 3)
1. User pastes X/YouTube URL in dashboard → POST `/api/links`.
2. `ingest/link-download.ts` ensures yt-dlp binary exists in `tools/` (download on first use),
   runs it with progress → SSE `link.progress`.
3. Downloaded file goes through the normal ingest path (validate → save → analyse).
4. Any failure returns a clear error + "upload the file instead" fallback. Never a stack trace.

### 3.5 Backup / restore / rescan
- **Backup:** zip `library/` + `inbox/` + sidecars + `index.db` (+ `moodboards` data) into
  `backups/inspiring-agent-YYYYMMDD-HHMMSS.zip` via archiver. Atomic: write temp, rename.
- **Restore:** unzip to a temp dir, validate, confirm with user, swap in, rebuild index.
- **Rescan:** walk `library/`, read each `item.json`, rebuild `index.db` from scratch.
  This is the recovery path if the DB is deleted or corrupted. See
  `backend/STORAGE_AND_FILESYSTEM.md`.

## 4. Concurrency & process model

- **Single Node process** (plus spawned ffmpeg/yt-dlp children). `better-sqlite3` is
  synchronous — keep transactions short; never hold a transaction across an `await`.
- **Analysis queue:** in-process queue, concurrency 1–2 (configurable, default 1 for video
  to avoid CPU spikes; images may run concurrently). Jobs persist in DB (`analysis_jobs`)
  so a crash mid-job can resume/retry on restart. See `MEDIA_ANALYSIS_PIPELINE.md`.
- **MCP sessions:** stateless Streamable HTTP (new `McpServer` per request) — see
  `backend/MCP_SPECIFICATION.md` §2 for why, and the stateful fallback.
- **SSE:** one event stream per browser tab; server broadcasts to all connected clients.
  Events are fire-and-forget; the dashboard refetches via TanStack Query on reconnect.

## 5. Configuration

| Source | Keys |
|---|---|
| CLI flags | `--home <path>`, `--port` (read-only display; fixed 4747 — flag exists only to fail clearly if overridden), `--stdio`, `--help` |
| Env | `INSPIRING_AGENT_HOME`, `INSPIRING_AGENT_PORT` (must be 4747 or unset — otherwise fail with explanation), `NODE_ENV` |
| Settings (DB-backed, editable in UI) | library location, upload limit (MB), auto-approve on/off + folder, theme, reduced motion, analysis concurrency |

Port rule (PRD §0/§13): **4747 is fixed.** If busy, print a clear error with how to free
it (e.g. `lsof -i :4747` / `netstat`) and exit non-zero. Never silently pick another port —
agents connect to a fixed URL.

## 6. Failure modes (design for these, do not discover them in production)

| Failure | Behaviour |
|---|---|
| Port 4747 busy | Clear error + exit. No silent switch. |
| ffmpeg/ffprobe missing or fails | Item saved; `analysis_status=failed` + retry button. Upload never fails because of analysis. |
| yt-dlp breaks (site change) | Clear error + manual-upload fallback + "Update downloader" button. Module is swappable. |
| DB deleted/corrupted | "Rescan library" rebuilds from files + sidecars. Backup restore as fallback. |
| Crash mid-analysis / mid-write | Atomic writes (temp+rename); jobs resume on restart; no partial files visible. |
| Disk full / permission denied | Actionable error naming the path and the fix. Never a raw stack trace in UI. |
| MCP client disconnects mid-call | Stateless transport: no session to clean up. Usage log only written on success. |
| Windows file locking | Retry with backoff on `EBUSY`/`EPERM`; never delete a file that is still open. |

Full error taxonomy: `engineering/ERROR_HANDLING.md`. Security boundaries: `engineering/SECURITY.md`.

## 7. What this architecture deliberately does NOT include

No cloud sync, no accounts, no telemetry, no AI model, no embeddings, no multi-user,
no audio pipeline, no browser extension. Each is a PRD §2 non-goal. Adding any of them
in v1 requires owner approval and reclassification as future work.
