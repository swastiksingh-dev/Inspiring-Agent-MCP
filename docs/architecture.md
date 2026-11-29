# Architecture

This is a short, practical map of how Inspiring Agent MCP fits together. The guiding idea is simple: **your files are the library; the database is only a rebuildable index.** Everything runs on your machine.

```text
Browser (dashboard) ──HTTP──▶ Fastify server 127.0.0.1:4747
                                 ├─ REST API   /api/*        (dashboard)
                                 ├─ SSE        /api/events    (live feed)
                                 ├─ MCP        /mcp           (agents, HTTP)
                                 ├─ Static     /              (web app)
                                 └─ Files      /files/*       (thumbs, frames)
OpenCode / Claude Code / Cursor ─HTTP──▶ /mcp
stdio-only clients ──stdio──▶ bridge ──HTTP──▶ /mcp

Server ──▶ core/ ──▶ SQLite index + files on disk
       ──▶ analysis/ (ffmpeg / sharp / pdfjs, job queue)
       ──▶ ingest/  (upload, link download)
       ──▶ sound/   (optional earshot engine, DSP fallback)
```

## 1. One server owns the library

A single background server listens on **`127.0.0.1:4747`** and owns the database, the analysis queue and the SSE hub. Multiple agents can connect at once. The port is fixed so agents always know the URL; if it is busy the server prints a clear error and exits — it never silently switches to another port.

The **stdio bridge** (`npx @swastiksinghdev/inspiring-agent-mcp --stdio`) is a thin proxy, not a second library owner. It checks `/api/health`; if the server is down it starts it, then proxies stdio ↔ HTTP MCP. It never opens the database directly. Running one server per agent would cause port and database fights, so this is a deliberate, locked decision.

The server binds only `127.0.0.1` and validates Host/Origin on every route to block DNS-rebinding and drive-by browser calls. There are no accounts, no telemetry and no startup network calls. Outbound requests happen only when you trigger a link download, a downloader update, an asset search, or a AI endpoint you configured yourself.

## 2. Files and sidecars are the truth

The default home is `~/InspiringAgent` (overridable with `INSPIRING_AGENT_HOME` / `--home`) and looks like this:

```text
~/InspiringAgent/
├── library/                     approved items; folders mirror your categories
│   ├── taste.md                 global/root taste profile
│   └── Launch Videos/
│       ├── taste.md
│       └── SaaS/
│           ├── taste.md
│           ├── vercel-launch.mp4
│           ├── vercel-launch.item.json       ← sidecar (user/agent truth)
│           └── vercel-launch.mp4.analysis/    ← regenerable machine cache
│               ├── thumb.jpg
│               ├── frames/frame-001.jpg …
│               ├── contact-sheet.jpg
│               ├── audio.json
│               ├── sound-map.jpg
│               └── analysis.json
├── inbox/                       agent-saved items awaiting your approval
├── .trash/                      deleted items/folders, kept for restore
├── index.db                     SQLite index — REBUILDABLE
├── backups/
├── tools/                       yt-dlp + optional earshot venv (first use)
└── settings.json                optional settings mirror for backup portability
```

- Every item has a **`.item.json` sidecar** next to it (title, description, why-I-like, tags, rating, source URL, status, agent name). Sidecars make the library portable and readable in Finder/Explorer.
- Every folder has a **`taste.md`**, created from a template if missing. Rescan never overwrites an existing one.
- Analysis artefacts are **cached and regenerable**. Deleting `<file>.analysis/` and retrying analysis recreates them; originals and sidecars are untouched.
- Writes are atomic (temp file in the same directory, then rename), so a crash never leaves a half-written file under its real name. Names are slugified with numeric suffixes — nothing is silently overwritten.

## 3. Rebuildable SQLite index

`index.db` stores folders, items, frames, moodboards, usage, jobs and settings, plus FTS5 for search. It is **an index, never the only copy of anything**. If it is lost or corrupted, "Rescan library" walks `library/` and `inbox/`, reads every sidecar, and rebuilds the tables from disk. Backups include the database and sidecars together. WAL mode and short transactions keep it responsive with several agents connected.

Database migrations are versioned and applied idempotently at startup. A fresh database is migrated and then rescanned, so deletion is a supported recovery path.

## 4. Folder taste inheritance

Folders on disk mirror categories, and **every folder carries a `taste.md`**. When an agent calls `get_folder("Launch Videos/SaaS")`, the server walks root → parent → child and returns each level's `taste.md` labelled by level, plus item summaries and subfolders. The same chain is available as the resource `inspiring://folder/{path}/taste`.

A short **why I like it** note on each item matters more than a long description: many free models cannot see images, so text is the fallback. The handshake tells agents to read `get_taste_profile` first, then `get_folder`, then `get_item`, and to log usage afterwards.

## 5. Analysis and the job queue

Ingestion is synchronous (validate → write file → sidecar → DB row → enqueue). **Analysis is always asynchronous**, so uploads never wait for ffmpeg.

- A persisted, single-worker FIFO queue processes jobs (video, image, GIF, PDF, note). Jobs survive a crash: `running` jobs are reset to `pending` on restart and retried up to three times with backoff.
- Video analysis uses `ffmpeg-static` / `ffprobe-static` (never a PATH lookup): metadata, scene cuts, up to 12 key frames spread across equal time buckets, a ≤1600 px contact sheet, dominant colours, plus deterministic audio analysis (`audio.json` + `sound-map.jpg`).
- Images/GIFs use `sharp`; PDFs use `pdfjs-dist` best-effort. A failure marks the item `analysis_status=failed` with a Retry button — the item itself is still saved.
- No AI model is involved in analysis. Progress, start, completion and failure events flow through the SSE hub so the dashboard updates live. Artefacts are generated once and served directly on reads.

## 6. MCP transports, tools and permissions

The MCP surface is **29 tools, 3 resources and 1 prompt**, over two transports:

- **Streamable HTTP** at `http://127.0.0.1:4747/mcp`, stateless (a fresh server per request), with DNS-rebinding protection enabled.
- **stdio bridge** for clients that cannot speak HTTP.

Tools are thin: validate input → call `core/` → format a compact response. Writes are deliberately gated:

- Agents can **read** everything approved, and **write** only `save_item` (→ Inbox), `update_item` (metadata only, marked agent-written), `log_usage` and `create_folder` (marked agent-created).
- There are **no** agent tools to rename or delete, approve Inbox items, change settings, run backup/restore/rescan, or access trash.
- Agent file paths are validated with `safeJoin` and must stay inside the library home. `get_item` is the one place absolute paths are returned intentionally, so agents can use local tools.

## 7. The Inbox gate and trash

`save_item` from an agent creates `status=inbox`, `created_by=agent` with the agent name. Auto-approve is **OFF by default**; when enabled it routes saves straight to a chosen folder. Otherwise the item waits in the Inbox until a human approves it into a folder, edits it, or rejects it. This is the core safety feature: humans stay in control.

Deleting a folder or item **never hard-deletes**. It moves to `.trash/` and sets a trashed flag; restore puts it back (with a numeric suffix if the original path is now occupied), and permanent deletion is a separate, explicit action.

## 8. Optional sound engine — and the DSP fallback

Sound **analysis** is always available and deterministic: `get_item_audio` reports loudness, silences, an estimated beat, sound-change moments, a plain-language reuse plan and feel narration, and a sound map image. No model, no download.

Sound **critique** has an optional upgrade: the MIT `Leonxlnx/earshot` engine, pinned to commit `7a7f7c5c70d4a763a1eca4b3666af7c77e313f97`, installed only into `<home>/tools/earshot-venv` by a **human** who sets `INSPIRING_AGENT_ALLOW_EARSHOT_INSTALL=1` in the server environment and explicitly confirms. An agent can never install software; `sound_ready({install:true})` only returns instructions. Listening models (~1.1 GB) are never downloaded automatically.

When the venv exists but listening weights are missing, `capabilityState` is `weights_missing_using_dsp_fallback` and the listening tools (`sound_timeline`, `sound_profile`, `sound_critique`) return a **working deterministic ffmpeg DSP report** instead of failing. When the venv is absent, those tools explain that a local operator must install it; all other sound tools (measure, make, kit, analysis, `check_my_edit`) still work. BPM is always labelled an estimate, and the final render gate is `check_my_edit`.

See [tools.md](tools.md) for the full tool list and [troubleshooting.md](troubleshooting.md) for install and recovery steps.
