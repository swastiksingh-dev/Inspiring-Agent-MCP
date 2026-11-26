# Directory Structure — Inspiring Agent MCP (repo to be built)

> **Purpose:** the exact repo layout the coding agent must create. Follow it file-for-file
> in Session 1; Session 2 adds `web/`; Session 3 adds packaging/docs. Do not invent a
> parallel layout. If you must deviate, record it in the handoff + update this file.
> **Source:** PRD §5 repo layout, expanded with the files the specs require.

## 1. Target layout

```text
inspiring-agent-mcp/
├── AGENTS.md                    # root entrypoint (from this pack) — keep, update as you build
├── PRD.md                       # original PRD (from this pack) — reference, do not edit
├── .agents/                     # this documentation pack — reference, do not delete
├── opencode.json                # OpenCode config (from opencode.json.example)
├── package.json                 # bin: inspiring-agent; engines node>=20; files whitelist
├── package-lock.json            # committed
├── tsconfig.json                # strict; paths for src/*; web/ has its own tsconfig
├── eslint.config.js             # flat config
├── .prettierrc                  # + .prettierignore
├── .gitignore                   # node_modules, dist, web/dist, *.db, backups, tools/
├── LICENSE                      # MIT
├── README.md                    # written in Session 3 (see github/README_SPECIFICATION.md)
├── CHANGELOG.md                 # from Session 3
│
├── src/                         # backend (TypeScript, ESM)
│   ├── cli.ts                   # entry: args, config, startup, port check, shutdown
│   ├── config.ts                # home dir, port, env, settings defaults
│   ├── server/
│   │   ├── app.ts               # Fastify factory (createApp) — testable without listen()
│   │   ├── routes.ts            # REST route registration
│   │   ├── sse.ts               # SSE hub (broadcast, heartbeat, reconnect)
│   │   ├── static.ts            # web/dist + /files/* serving
│   │   └── guards.ts            # Origin/Host validation, error handler, 404
│   ├── mcp/
│   │   ├── server.ts            # McpServer factory + transport wiring (/mcp + stdio bridge)
│   │   ├── tools.ts             # registerTool × 14 (thin: validate → core → format)
│   │   ├── resources.ts         # inspiring://taste, folder taste, moodboard
│   │   ├── prompts.ts           # use_my_taste
│   │   └── agent.ts             # agent-name extraction, usage logging hook
│   ├── core/
│   │   ├── folders.ts           # CRUD, move, reorder, tree, breadcrumbs, counts
│   │   ├── items.ts             # CRUD, tags, ratings, search, filters, sort
│   │   ├── taste.ts             # taste.md template, read/write, inheritance chain
│   │   ├── moodboards.ts        # boards + membership
│   │   ├── usage.ts             # usage_log writes + stats ("used N, M good")
│   │   ├── inbox.ts             # agent-save intake, approve/edit/delete, auto-approve
│   │   ├── trash.ts             # .trash move/restore/permanent-delete
│   │   ├── backup.ts            # zip backup/restore, folder/moodboard export
│   │   ├── rescan.ts            # rebuild index.db from files + sidecars
│   │   └── paths.ts             # home layout, slugify, safe-join, atomic write
│   ├── db/
│   │   ├── schema.ts            # DDL (see backend/DATA_MODEL.md)
│   │   ├── migrate.ts           # versioned migrations (PRAGMA user_version)
│   │   ├── db.ts                # open/close, WAL, busy_timeout, pragmas
│   │   └── repos.ts             # typed repository functions (only place with SQL)
│   ├── analysis/
│   │   ├── queue.ts             # job queue (persisted jobs, retry, concurrency)
│   │   ├── video.ts             # ffprobe, scene cuts, key frames, contact sheet
│   │   ├── image.ts             # sharp thumbnails + dominant colors
│   │   ├── pdf.ts               # pdfjs page count + first-page thumb (best effort)
│   │   └── ffmpeg.ts            # binary paths, spawn helpers, timeouts
│   ├── ingest/
│   │   ├── upload.ts            # multipart handling, validation, save, enqueue
│   │   ├── link-download.ts     # yt-dlp module (isolated, swappable) — Session 3
│   │   └── validate.ts          # type/size/name allowlists (shared by all ingest paths)
│   └── types.ts                 # shared types (Item, Folder, AnalysisResult, …)
│
├── web/                         # dashboard (React + Vite + TS) — Session 2
│   ├── index.html
│   ├── vite.config.ts           # proxy /api → 127.0.0.1:4747; build → dist/
│   ├── tailwind.css             # Tailwind v4 @theme tokens (see DESIGN_SYSTEM.md)
│   ├── src/
│   │   ├── main.tsx             # QueryClient + router + providers
│   │   ├── App.tsx              # shell: sidebar, topbar, routes, palette, toasts
│   │   ├── api/client.ts        # typed REST client (mirrors REST_API_SPEC.md)
│   │   ├── api/hooks.ts         # TanStack Query hooks
│   │   ├── api/events.ts        # SSE subscription → query invalidation
│   │   ├── store.ts             # Zustand (UI prefs, selection — server state stays in Query)
│   │   ├── assets.ts            # ONE config for all brand images (swap placeholders easily)
│   │   ├── components/          # Button, Card, Dialog, Sheet, Tabs, Tooltip, Toast,
│   │   │                        # CommandPalette, FolderTree, ItemCard, TasteEditor, …
│   │   ├── screens/             # Home, Folder, ItemDetail, Inbox, Moodboards,
│   │   │                        # Activity, Settings, Onboarding
│   │   └── motion/              # shared variants, useReducedMotion, AsciiHero, Mascot
│   └── dist/                    # build output (served by Fastify; gitignored)
│
├── assets/                      # brand assets (Session 3; placeholders in Session 2)
│   ├── banner.png  social-preview.png  mascot.png  logo-mark.svg
│   ├── hero-ascii.png  empty-library.png  empty-inbox.png  og-dashboard.png
│   └── mascot-sprite.png        # idle/blink/hop/sleep/surprised (optional)
│
├── docs/                        # built-repo docs (handoffs live here)
│   ├── SESSION_1_HANDOFF.md     # written at end of Session 1
│   ├── SESSION_2_HANDOFF.md     # written at end of Session 2
│   ├── agent-guide.md           # Session 3: how agents should use the MCP
│   ├── writing-taste.md         # Session 3: how to write great taste.md
│   ├── troubleshooting.md       # Session 3
│   └── RELEASE_CHECKLIST.md     # Session 3
│
├── test/
│   ├── fixtures/                # sample video/image/gif/pdf (small, committed)
│   ├── unit/                    # core/, db/, paths, validate (Vitest)
│   ├── integration/             # server + MCP SDK client (Vitest)
│   └── e2e/                     # Playwright (Session 2+)
│
├── .github/
│   ├── workflows/ci.yml         # build + lint + test (matrix added Session 3)
│   ├── ISSUE_TEMPLATE/          # bug + feature (Session 3)
│   └── PULL_REQUEST_TEMPLATE.md # Session 3
├── CONTRIBUTING.md              # Session 3
└── SECURITY.md                  # Session 3 (repo-level disclosure policy)
```

## 2. Naming & organisation rules

- **Backend:** ESM (`"type": "module"`), `.ts` files, kebab-case file names, one
  responsibility per file. Exported core functions get JSDoc (NFR-QUAL-01).
- **Frontend:** PascalCase components, one component per file under `web/src/components/`
  (small related ones may share a file if < 100 lines — record the exception).
- **Tests mirror source:** `src/core/folders.ts` → `test/unit/folders.test.ts`.
- **No `utils.ts` dumping grounds.** Helpers live in the module that owns them
  (`paths.ts`, `validate.ts`, `ffmpeg.ts`). A shared helper needs two real callers.
- **SQL only in `db/repos.ts`.** No SQL strings anywhere else (grep must prove it).
- **MCP tool handlers are thin:** validate (Zod) → call `core/` → format response.
  No business logic in `mcp/tools.ts`.

## 3. What NOT to create

- No `server/` inside `web/`, no Node code inside `web/src/` (except `api/client.ts`).
- No second database, no ORM folder, no `utils/` mega-folder.
- No committed `*.db`, `backups/`, `tools/yt-dlp`, or `web/dist/` (all gitignored).
- No `.agents/` edits during implementation except via the change-control in
  `.agents/AGENTS.md` §9 (append decisions; never rewrite history).

## 4. Session-by-session creation order

- **Session 1:** `package.json`, `tsconfig`, `eslint`, `src/cli.ts`, `src/config.ts`,
  `src/server/*`, `src/mcp/*`, `src/core/*`, `src/db/*`, `src/analysis/*`,
  `src/ingest/upload.ts` + `validate.ts`, `test/*`, `.github/workflows/ci.yml`.
  (`web/` is NOT created yet — the server serves a placeholder page at `/`.)
- **Session 2:** `web/*` (full dashboard), `assets/` placeholders, `test/e2e/*`.
- **Session 3:** `src/ingest/link-download.ts`, real `assets/*`, `docs/*` (except handoffs),
  `CONTRIBUTING.md`, `SECURITY.md`, `README.md`, `CHANGELOG.md`, packaging fields.
