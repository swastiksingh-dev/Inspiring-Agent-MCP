# Session 1 Handoff — Inspiring Agent MCP

> Read this first. Be honest: an accurate "not done" helps; a fake "done" breaks everything.

**Session:** 1 (Foundation, backend only) · **Date:** 2026-11-26 · **Agent/model:** OpenCode (Hy4 flash Free)
**Repo state at start:** documentation pack only, no `docs/`, no `.git`, no `package.json`. Session confirmed by absence of any handoff.

## 1. Completed (with evidence)

- [x] **Scaffold** — `package.json` (bin `inspiring-agent`, `engines.node >=20`, MIT `LICENSE`, `.gitignore`), strict `tsconfig.json` + `tsconfig.build.json`, ESLint 10 flat config, Prettier, Vitest 5 + v8 coverage, `.github/workflows/ci.yml` (Linux, Node 20 + 22), `package-lock.json` committed. `git init` performed (no repo existed). Evidence: `npm run build`, lint, typecheck, format:check all green (§4).
- [x] **PRD §0 verification** — npm name, MCP SDK API, port all checked before coding (§5).
- [x] **Config/CLI** — `--home` > `INSPIRING_AGENT_HOME` > `~/InspiringAgent`; fixed `127.0.0.1:4747`; `INSPIRING_AGENT_PORT` override rejected; `--stdio`; `--help`; Pino logging; home skeleton + root `taste.md`; graceful shutdown. Evidence: live smoke (§6) + busy-port test.
- [x] **Database** — exact DDL tables/indices from `DATA_MODEL.md`, WAL/FK/`busy_timeout=5000`, versioned migrations via `PRAGMA user_version`, FTS5, typed repositories with parameterised SQL only in `src/db/repos.ts` (DDL in `src/db/schema.ts`).
- [x] **Core library** — folders (create/rename/move/trash/restore/reorder/meta/breadcrumbs/tree), `taste.md` template + root→parent→child inheritance, items + `item.json` sidecars, tags/ratings/usage, moodboards, inbox (approve/reject/bulk + auto-approve), trash, zip backup/restore, rescan. Folder IDs are preserved on disk via `.folder.json` so rescan/restore keeps UUIDs stable.
- [x] **Upload ingest** — streaming multipart with per-file results, allow/blocklists + double-extension block, magic-byte sniff, name sanitisation, atomic writes, collision suffixes, size limit.
- [x] **Analysis pipeline** — persisted FIFO job queue with 3 retries/backoff/crash recovery; ffprobe metadata, scene-cut detection, up to 12 key frames, timestamp-labelled contact sheet, sharp thumbnails + 5-colour quantisation, GIF first frame, best-effort PDF page count, `analysis.json`, SSE progress, retry endpoint.
- [x] **REST + SSE** — every endpoint in `REST_API_SPEC.md` implemented; link endpoints return an explicit `NOT_IMPLEMENTED` (501) because yt-dlp is Session 3; `/api/events` hub with 25 s heartbeat; placeholder page at `/` with CSP (no dashboard).
- [x] **MCP** — all 14 tools, 3 resources (2 templates), `use_my_taste` prompt, exact handshake instructions, stateless Streamable HTTP at `/mcp`, stdio bridge (`--stdio`) that starts the server if needed. Verified with SDK client over both transports (§6).
- [x] **Security** — localhost bind, Host/Origin guard, MCP transport hardening, `safeJoin` choke point, filename sanitisation, zip-slip checks, argv-only process spawning, CSP + nosniff, no telemetry. The 7 tests in `SECURITY.md` §5 are implemented (2 in `mcp.test.ts`, 5 in `server.test.ts`).
- [x] **Tests** — 33 tests across 6 files (3 unit, 2 integration, fixtures generator); SDK client calls every tool/resource/prompt; upload→analysis→search, inbox→approve, backup→restore→rescan, trash round-trip, SSE. Coverage: **85.46% statements / 90.08% lines** on `src/core/` + `src/mcp/` (gate ≥80% met). Handoff written.

## 2. Remaining / not done (plainly)

- **`web/` dashboard** — deliberately out of scope; `/` serves a placeholder. Session 2.
- **Link download / yt-dlp** — deliberately out of scope (Session 3). `save_item {kind:'url'}` creates a `type='link'` item with `source_url` and status `inbox`; no media is downloaded and the tool message says so. `/api/links*` return 501.
- **PDF first-page thumbnail** — not generated. `pdfjs-dist` gives page count; Node rendering needs a canvas backend that is not in the locked stack. Failure is non-fatal per FR-ANALYSIS-03, but the thumbnail part is genuinely not done.
- **Settings "move library"** — copies `library/` and `inbox/` to the new path and persists `library_location`, but the running server keeps using its original home until it is restarted with `--home <newPath>`. No atomic swap of the active process.
- **Branch coverage 67.14%** — statements (85.46%) and lines (90.08%) clear the 80% gate; branch coverage does not. Extra branch tests would be welcome but were not required by the stated gate.
- **`npm run build` output (`dist/`) was built locally but `npm pack` / clean-install were not attempted** (Session 3 scope).
- **CI workflow was written but not executed** — there is no GitHub remote in this workspace, so no CI run URL exists. Do not claim CI green.

## 3. Known issues

| # | Issue | Reproduction | Severity | Workaround |
|---|---|---|---|---|
| 1 | npm 11 blocks install scripts on first install | Fresh `npm install` warns about `ffmpeg-static`, `esbuild`, `better-sqlite3`. | med | `npm install-scripts approve ffmpeg-static esbuild better-sqlite3`; binaries then work. CI (npm 10) runs scripts normally. |
| 2 | `npm rebuild better-sqlite3` fails on this Windows machine | `npm rebuild better-sqlite3` → `node-gyp` "missing any Windows SDK". | low | Do not rebuild: the package ships prebuilt `prebuilds/win32-x64.node`; `import('better-sqlite3')` works (verified). |
| 3 | FTS5 table differs from the spec's external-content form | `DATA_MODEL.md` §2 asks for `content='items'`; that cannot support computed `tags_text`/`folder_path` columns on rebuild/delete (SQLite `no such column: T.tags_text`). | low | Used a standalone FTS5 table with INSERT/UPDATE/DELETE triggers + `rebuildFts()`. Search behaviour is unchanged; deviation recorded in §5. |
| 4 | `typescript` pinned to `^5.9`, not the latest 7.x | `typescript-eslint@8.74.0` peer requires `typescript <6.1.0`; TS 7 breaks the lint toolchain. | low | Pin retained (D-15 resolution); recorded in `DECISIONS_AND_ASSUMPTIONS.md` §6. |
| 5 | `@types/node` is `^24`, not the pack's `^20` | `npm install` with `^20` → ERESOLVE: `vitest@5.1.2` peer needs `^22 || >=24`. | low | Amended D-18 in the decisions log; local runtime is Node v24.22.3. |
| 6 | stdio bridge is excluded from coverage | `src/mcp/server.ts` uses `/* v8 ignore start/stop */` around the proxy; it cannot be covered by an in-process test. | low | It was exercised live over real stdio (§6). Manual re-check before relying on changes. |
| 7 | Folder deletion/restore uses `.trash/<timestamp>-<slug>/` with `meta.json` | Manual `DELETE /api/folders/:id` then `GET /api/folders` — folder is gone from lists (by design). | info | Restore with `POST /api/trash/folder/:id/restore`. Permanent delete needs explicit `DELETE /api/trash/:kind/:id`. |
| 8 | Agent identity over stateless HTTP is header-based | SDK 1.x does not expose `clientInfo` to per-request tool handlers in stateless mode. | low | Bridge/client can send `x-agent-name`; otherwise `unknown-agent`. Documented for Session 2/3 config snippets. |

## 4. Tests run (exact commands + actual results)

All commands run from `D:\Inspiring Agent MCP` on Windows / Node v24.22.3 / npm 11.19.1.

```text
$ npm run lint
> eslint .
(no output) — exit 0

$ npm run typecheck
> tsc --noEmit
(no output) — exit 0

$ npm test
> pretest: tsx test/fixtures/generate.ts   → "Fixtures generated."
> vitest run
 Test Files  6 passed (6)
      Tests  33 passed (33)
   Duration  6.16s

$ npm run coverage
> vitest run --coverage
 Test Files  6 passed (6)
      Tests  33 passed (33)
 Coverage summary: Statements 85.46% (747/874) · Branches 67.14% (374/557)
                   Functions 86.62% (149/172) · Lines 90.08% (709/787)
 core: 85.31% stmts / 90.37% lines   mcp: 86.18% stmts / 88.81% lines

$ npm run format:check
 Checking formatting... All matched files use Prettier code style!

$ npm run build
> tsc -p tsconfig.build.json
(no output) — exit 0
```

Test files: `test/unit/{paths,validate,core,extra}.test.ts`, `test/integration/{server,mcp}.test.ts`, fixtures generator `test/fixtures/generate.ts` (runs automatically via `pretest`). Fixtures are generated, not committed (per `TESTING_STRATEGY.md` §2).

## 5. Decisions & deviations

- **PRD §0 verification results:**
  1. `npm view inspiring-agent-mcp version` → `E404 Not Found` — **name available** (re-verify at publish time in Session 3).
  2. MCP SDK: installed `@modelcontextprotocol/sdk@1.32.2`. Read the v1.x README + stateless server example from GitHub. Confirmed `McpServer`, raw-Zod-shape `registerTool`, `registerResource`/`ResourceTemplate`, `registerPrompt`, `instructions`, `sessionIdGenerator: undefined`, and POST / GET-405 / DELETE-405 wiring. Note: the SDK's `main` branch is now v2 (`@modelcontextprotocol/server` / `client`); v1.x is the maintenance line and is what the specs pin.
  3. Port 4747 was free before start (`Get-NetTCPConnection -LocalPort 4747` returned no listener); the app binds `127.0.0.1` and fails with an actionable message when the port is busy.
- **Deviations from specs** (all documented, owner approval not obtained — none changes a locked §7 decision):
  - `FTS5` is standalone rather than external-content (see known issue 3); `src/db/schema.ts` + this handoff updated.
  - `src/db/schema.ts` holds DDL; `src/db/repos.ts` holds every DML query (`DATA_MODEL.md` says "SQL only in repos.ts"; DDL must live somewhere, and the directory spec lists `schema.ts`).
  - `@types/node ^24` (amended D-18 in `decisions/DECISIONS_AND_ASSUMPTIONS.md` §6), `typescript ^5.9` (D-15 resolution).
  - `tsconfig.build.json` added (not in `DIRECTORY_STRUCTURE.md`) so `npm run build` emits only `src/`; `src/ffprobe-static.d.ts` added for the untyped binary package.
  - `save_item(kind='url')` creates the link item without downloading (Session 3 module absent).
  - Backup restore rebuilds the index via rescan from extracted files instead of copying the zipped `index.db` — the DB is documented as a rebuildable index and files are the truth.
  - Extra `.folder.json` file per folder (hidden) stores the folder UUID for stable rescan/restore. Session 2 must skip dotfiles in folder views.

## 6. How to run it now

```bash
npm install                       # npm 11: approve install scripts (known issue 1)
npx tsx src/cli.ts --home <path>  # starts on http://127.0.0.1:4747
curl http://127.0.0.1:4747/api/health
# MCP (Streamable HTTP): http://127.0.0.1:4747/mcp
# stdio bridge: npx tsx src/cli.ts --stdio  (or `npx inspiring-agent-mcp --stdio` after packaging)
npm test                          # generates fixtures automatically via pretest
```

**Live smoke performed (exact commands + output):**
```text
$ npx tsx src/cli.ts --home C:\Users\dell\AppData\Local\Temp\opencode\smoke-home
{"msg":"Server listening at http://127.0.0.1:4747"}
Inspiring Agent MCP listening on http://127.0.0.1:4747

$ curl http://127.0.0.1:4747/api/health
{"ok":true,"version":"0.1.0","homeDir":"...\\smoke-home","port":4747}

$ npx tsx smoke-tmp.ts   (SDK Client over HTTP + SDK Client over stdio)
HTTP instructions: You are connected to Inspiring Agent MCP, the user's local taste library.
HTTP tools: 14
HTTP get_taste_profile isError: false
HTTP create_folder: { "id": "...", "path": "Smoke Folder", "agentCreated": true }
HTTP save_item: { "id": "...", "status": "inbox", "folderPath": null, "message": "Saved to the user Inbox for approval." }
STDIO tools: 14
STDIO get_taste_profile isError: false

$ npx tsx src/cli.ts --home ...   (while port 4747 was busy)
Inspiring Agent MCP failed to start: Port 4747 on 127.0.0.1 is already in use. Stop the other
process or free the port (e.g. 'netstat -ano | findstr :4747' on Windows, 'lsof -i :4747' on
macOS/Linux), then start Inspiring Agent MCP again. The port is fixed at 4747 so agents always
know where to connect.
Exit code: 1

$ Invoke-WebRequest ... then Stop-Process -Id <listener>   # smoke server stopped
```
`smoke-tmp.ts` and the smoke home were deleted after verification; they are not in the repo.

## 7. Exact next steps (for Session 2)

1. Read `PRD.md` §10, `.agents/frontend/*`, `.agents/backend/REST_API_SPEC.md`, and **this handoff** first. Do not change the REST/MCP contracts without re-running these tests.
2. Scaffold `web/` (Vite 8 + React 19 + Tailwind v4 CSS-first + Radix + TanStack Query + Zustand + Framer Motion, one icon set) and add the dev proxy `/api` and `/mcp` → `http://127.0.0.1:4747`.
3. Replace the placeholder route in `src/server/static.ts` with `web/dist` SPA serving. Keep `/files/*` as-is (read-only, `safeJoin`, nosniff). The server still owns the dashboard; no Node code inside `web/src/`.
4. Build the typed REST client from `REST_API_SPEC.md` (shapes below) and wire TanStack Query + `/api/events` invalidation. SSE event names are exactly: `item.created`, `item.updated`, `item.deleted`, `folder.changed`, `taste.updated`, `analysis.started`, `analysis.progress`, `analysis.completed`, `analysis.failed`, `inbox.received`, `usage.logged`, `backup.completed`, `rescan.completed`, `moodboard.changed`. Payloads are minimal — refetch after an event.
5. Implement the 8 screens from `UI_UX_SPECIFICATION.md` with tokens from `DESIGN_SYSTEM.md`. Load every brand image through one `web/src/assets.ts` config; placeholders are fine until Session 3 drops real assets.
6. Skip dotfiles (`.folder.json`) in the folder tree/grid. The `item.json` sidecar is the portable metadata; the UI edits items through `PATCH /api/items/:id`, never by writing sidecars directly.
7. Run `npm run lint && npm run typecheck && npm test` after each screen group; add Playwright checks for onboarding, create folder, upload, taste edit, inbox approve; write `docs/SESSION_2_HANDOFF.md`.

## 8. Contract notes (REST/MCP)

- **All REST endpoints in `REST_API_SPEC.md` are implemented** with `limit` (default 20, max 100) + `offset` + `{ items, total, limit, offset }` on lists, standard error envelope, and 201/204 codes. Additional implemented endpoints: `GET /api/folders/:id/breadcrumbs`, `POST /api/folders/:id/export`, `POST /api/moodboards/:id/export`.
- `GET /api/health` → `{ ok, version, homeDir, port }`; `port` is the *actual* bound port (4747 in production, ephemeral in tests).
- Item summary/detail shapes match the spec. `thumbnailPath` is **relative to homeDir** (e.g. `library/Foo/x.mp4.analysis/thumb.jpg`) — prefix with `/files/` in the dashboard. Detail adds `analysis`, `frames`, `contactSheetPath`, `analysisStatus`, `analysisError`, `usage`, `folderPath`.
- List filters and sorts exactly as specified: `type`, `tag`, `minRating`, `status`, `createdBy`, `folderId`, `sort=newest|rating|mostUsed`. Colour filter is not implemented in REST (FTS/JSON colour matching remains a v1 approximation per `DATA_MODEL.md` §2; flag as a gap if Session 2 needs it).
- `POST /api/upload` is multipart with `folderId` + `files[]` + optional `title`, `description`, `whyILike`, `tags` (JSON string), `rating`. Returns `{ items, errors }`; one bad file never fails the batch.
- `GET /api/inbox` returns **inbox-only** items. Approve via `POST /api/inbox/:id/approve { folderId }` moves the file + sidecar + analysis artefacts into the folder and flips status to `approved`.
- MCP: 14 tool names are exact; no rename/delete/approve/backup/settings tools exist for agents. Tools return compact text JSON (no `outputSchema`/`structuredContent` in v1 — handlers return text content only). `get_item` and `get_item_image` write usage rows; `update_item` sets `agentWritten=true` until a user PATCH clears it.
- Agent name for usage logs comes from the `x-agent-name` header (fallback `unknown-agent`); the stdio bridge forwards client info via that header.
- Link endpoints (`/api/links`, `/api/links/downloader`, `/api/links/downloader/update`) exist but return 501 / `{installed:false}` until Session 3.
- `save_item(kind='url')` stores a `link` item with `source_url` and a clear "download ships later, upload instead" message.
