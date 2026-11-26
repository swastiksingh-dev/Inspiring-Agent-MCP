# Backend — Server Architecture

> **Scope:** Fastify app, process lifecycle, config, SSE, static/file serving, logging.
> **Read with:** `REST_API_SPEC.md` (routes), `MCP_SPECIFICATION.md` (`/mcp` wiring),
> `engineering/SECURITY.md` (guards), `engineering/ERROR_HANDLING.md` (error shape).
> **Requirements:** FR-PRODUCT-06, NFR-SEC-01, NFR-REL-01.

## 1. Process model

- **One Node process** started by `src/cli.ts`. It owns the library, the SQLite connection,
  the analysis queue, and the SSE hub. The stdio bridge (`--stdio`) is a separate thin
  process that either spawns this server or proxies to it (see `MCP_SPECIFICATION.md` §3).
- **Startup order:** parse args → resolve home dir → open DB + run migrations → ensure
  library skeleton (`library/`, `inbox/`, `backups/`, `tools/`, root `taste.md`) →
  resume pending analysis jobs → build Fastify app → listen on `127.0.0.1:4747`.
- **Shutdown:** on `SIGINT`/`SIGTERM`, stop accepting, finish in-flight writes, close DB,
  exit 0. Never kill ffmpeg children mid-write without marking the job retryable.

## 2. Fastify app factory (`src/server/app.ts`)

Export `createApp(deps)` that builds the Fastify instance **without listening**, so tests
can `app.inject()` / `app.listen({ port: 0 })` without touching port 4747.

```ts
// Shape (illustrative — implement to this contract)
export interface AppDeps {
  config: Config;          // homeDir, port, uploadLimitBytes, …
  db: Db;                  // better-sqlite3 handle (WAL, busy_timeout=5000)
  core: CoreServices;      // folders, items, taste, moodboards, usage, inbox, trash, backup, rescan
  queue: AnalysisQueue;    // enqueue + status
  events: EventHub;        // SSE broadcast
  logger: PinoLogger;
}
export function createApp(deps: AppDeps): FastifyInstance { /* … */ }
```

- Register plugins in this order: `@fastify/multipart` (upload limits) → `@fastify/static`
  (`web/dist` at `/`, `/files/*` handler) → REST routes → MCP route → SSE route → guards.
- **Body parsing:** JSON default (limit 1 MB); multipart only on `/api/upload`;
  `/mcp` uses a passthrough parser (raw body for the MCP transport — see MCP spec §3).
- **No CORS wildcard.** Do not register `@fastify/cors` with `origin: '*'`.
  Same-origin dashboard needs no CORS. Cross-origin browser calls must be rejected
  by the Origin/Host guard (§4), not allowed by CORS.

## 3. Configuration (`src/config.ts`)

| Key | Source (priority) | Default | Notes |
|---|---|---|---|
| `homeDir` | `--home` > `INSPIRING_AGENT_HOME` > `~/InspiringAgent` | `~/InspiringAgent` | Create if missing. Resolve to absolute path. |
| `port` | fixed | `4747` | If `INSPIRING_AGENT_PORT` is set and ≠ 4747, fail with explanation (agents use a fixed URL). |
| `host` | fixed | `127.0.0.1` | Never `0.0.0.0`. |
| `uploadLimitBytes` | Settings DB > default | 2 GB | Editable in Settings (FR-PRODUCT-04). Enforced in multipart + `validate.ts`. |
| `autoApprove` | Settings DB | `false` | + `autoApproveFolderId`. Default OFF (FR-AGENT-06). |
| `analysisConcurrency` | Settings DB | 1 (video) | Images may run at 2. Keep simple: single worker, FIFO. |
| `logLevel` | `LOG_LEVEL` env > default | `info` (`debug` in dev) | Pino. Never log file contents or `taste.md` bodies. |

Settings persist in a `settings` table (key/value JSON). Changing library location uses the
move helper (copy + verify + swap), never a silent path change — see `STORAGE_AND_FILESYSTEM.md`.

## 4. Security guards (`src/server/guards.ts`) — summary

Full spec: `engineering/SECURITY.md`. Implementation checklist:

1. **Bind** `127.0.0.1` only. Log the bound address at startup.
2. **Origin/Host check** on every request (REST + MCP + SSE + files): allow only
   `Host: localhost:4747` / `127.0.0.1:4747` (and `localhost` without port in dev) and
   `Origin` absent or same-host. Reject others with `403` + JSON error. This blocks
   DNS-rebinding and drive-by browser calls to the local server.
3. **Path safety:** every filesystem path derived from user input goes through
   `core/paths.ts` `safeJoin(homeDir, …)` — resolve, then assert the result is inside
   `homeDir`. Failure → `400` with a generic message (do not echo the attempted path).
4. **Error handler:** one Fastify error handler maps everything to the standard error
   envelope (`engineering/ERROR_HANDLING.md`). Stack traces go to logs only, never to clients.

## 5. REST routes (`src/server/routes.ts`)

All endpoints are specified in `REST_API_SPEC.md`. Implementation rules:

- Every handler: Zod-validate input → call `core/` → return JSON. No SQL, no fs, no ffmpeg
  in route handlers.
- Every list endpoint: `limit` (default 20, max 100) + `offset` (default 0) + `total`.
- Every mutation that changes library state emits an SSE event (§6) **after** the DB commit.
- Upload (`POST /api/upload`) streams to disk (never buffers a 2 GB file in memory).
  Per-file progress is a client-side XHR/fetch upload event; the server responds per file
  (see `MEDIA_INGESTION.md`).

## 6. SSE event hub (`src/server/sse.ts`)

- **Endpoint:** `GET /api/events` (text/event-stream). Heartbeat comment every 25 s.
  `Cache-Control: no-cache`, `Connection: keep-alive`. No auth (localhost-only + guard).
- **Events** (JSON `data`, `event` = type):
  `item.created`, `item.updated`, `item.deleted`, `folder.changed`, `taste.updated`,
  `analysis.started`, `analysis.progress` (throttled), `analysis.completed`,
  `analysis.failed`, `inbox.received`, `usage.logged`, `link.progress`, `link.completed`,
  `link.failed`, `backup.completed`, `rescan.completed`.
- **Payload:** minimal (`{ id, folderId?, status? }`) — the client refetches via TanStack
  Query. Never stream file contents or `taste.md` bodies over SSE.
- **Reconnect:** client uses `EventSource` (auto-reconnect) + refetch-on-visible.
  Server keeps no per-client state beyond the response object. Broadcast is fire-and-forget;
  a slow client must never block a mutation (drop its stream on write error).

## 7. Static & file serving (`src/server/static.ts`)

- `/` serves `web/dist/index.html` (SPA fallback for client routes). In Session 1 (no `web/`
  yet), serve a minimal placeholder page linking to `/api/health` — do not build a dashboard.
- `/files/*` serves thumbnails, frames, contact sheets, and originals **read-only**,
  with `Content-Type` from extension allowlist, `X-Content-Type-Options: nosniff`,
  `Content-Disposition: inline` for media (never `attachment` for images the UI needs).
  `dotfiles: 'deny'`, `index: false`, `maxAge` for immutable analysis artefacts.
  Every `/files/*` path goes through `safeJoin` + existence check. No directory listing.
- `GET /api/health` → `{ ok: true, version, homeDir, port }` (no sensitive paths beyond homeDir).

## 8. Logging (Pino via Fastify)

- One logger instance, passed via `deps`. Request logs at `info` in dev, `warn`+ in prod
  (or `silent` for `/files/*` thumbnail noise — log at `debug`).
- Log: startup (home, port, version), mutations (method + path + status), analysis job
  start/finish/fail, MCP tool calls (name + agent + duration, **not** arguments with file bodies),
  errors with stack.
- Never log: file contents, `taste.md` bodies, full URLs with tokens, or user notes.
- `LOG_LEVEL=debug` enables verbose analysis/ffmpeg command logging (commands, not output dumps).

## 9. Testing hooks

- `createApp()` + `app.inject()` for REST tests (no port needed).
- MCP integration tests start the real server on an ephemeral port with a temp `homeDir`
  and connect via the MCP SDK client (see `engineering/TESTING_STRATEGY.md`).
- SSE tests: open `/api/events`, perform a mutation, assert the event arrives within 2 s.
