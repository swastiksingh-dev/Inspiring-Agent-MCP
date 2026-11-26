# Tech Stack — Inspiring Agent MCP

> **Purpose:** the exact stack, verified versions, and why each dependency exists —
> so the coding agent installs the right things once and does not guess or swap them.
> **Verified:** 2026-11-26 via `npm view <pkg> version` (see `decisions/RESEARCH_NOTES.md`).
> Re-run `npm view` at Session 1 start; if a major version has moved, follow
> `engineering/DEPENDENCY_POLICY.md` (pin, read changelog, update this file + handoff).

## 1. Runtime & language

| Choice | Version (verified) | Notes |
|---|---|---|
| Node.js | **20+** (engines `>=20`) | LTS. `@types/node` must match the runtime major (`^20.x`), **not** latest types. |
| TypeScript | **^5.9** recommended (see warning) | `npm view typescript` returned `7.0.2` on 2026-11-26. TS 7 is a native-port major that may break ESLint/Vite plugins. **Session 1 MUST** try latest, and if any tooling breaks, pin `typescript@^5.9` and record it here + handoff. Do not silently stay on a broken major. |
| Package manager | npm (lockfile committed) | `package-lock.json` MUST be committed. No yarn/pnpm mixing. |

## 2. Backend (verified 2026-11-26)

| Package | Verified | Responsibility | Why this one |
|---|---|---|---|
| `fastify` | 5.12.8 | HTTP server, routing, uploads, SSE, static files | Fast, typed, plugin model; PRD baseline. Bind `127.0.0.1` only. |
| `@fastify/multipart` | 10.1.9 | Multipart upload parsing | Required by Fastify for file uploads. Verify peer range against installed Fastify major at install time. |
| `@fastify/static` | 11.0.0 | Serve `web/dist` + `/files/*` | Official plugin; set `dotfiles: 'deny'`, `index: false` for `/files`. |
| `@modelcontextprotocol/sdk` | 1.32.2 | MCP server (`McpServer`, `registerTool`, Streamable HTTP + stdio transports) | Official SDK. API notes in §5 below — read before coding. |
| `better-sqlite3` | 13.2.0 | SQLite index + FTS5 | Synchronous, fast, single-file DB. Prebuilt binaries; no native build on most platforms. |
| `zod` | 4.6.7 | Validation (REST + MCP tool schemas) | MCP SDK expects Zod raw shapes. **Zod v4:** `import { z } from 'zod'` is v4. Do not use v3 syntax (`z.string().datetime()` etc. changed). |
| `sharp` | 0.35.5 | Image thumbnails, dominant colors, contact-sheet assembly | Industry standard; prebuilt binaries. |
| `ffmpeg-static` | 5.3.0 | ffmpeg binary (bundled path, nothing for user to install) | PRD requirement. Use `require('ffmpeg-static')` path; never assume `ffmpeg` on PATH. |
| `ffprobe-static` | 3.1.0 | ffprobe binary (metadata, scene detection) | Pair with ffmpeg-static. |
| `pino` | 10.4.0 | Logging (Fastify's built-in logger uses pino) | Fastify already depends on pino — do not add a second logger. Configure pretty-print in dev only. |
| `archiver` | 8.0.0 | Backup zips | PRD baseline. |
| `unzipper` | 0.12.5 | Restore zips | PRD baseline. Validate entries against zip-slip (see SECURITY.md). |
| `chokidar` | 6.0.0 | **Optional:** notice files changed outside the app | PRD marks optional. Session 1 MAY skip it; if added, it only *notices* changes and prompts rescan — it never auto-deletes DB rows. |

**Deliberately NOT added (backend):**

- `@fastify/cors` with `*` — **forbidden.** Localhost-only server with Origin/Host validation
  (see SECURITY.md). If a plugin is needed, configure an explicit allowlist, never wildcard.
- `@fastify/helmet` — optional; localhost dashboard does not need a full helmet suite.
  Add only if the security review (Session 3) justifies it, and record why.
- `yt-dlp-exec` — **do not use.** PRD requires yt-dlp downloaded on first use into `tools/`,
  not bundled in the npm package. Implement the download in `ingest/link-download.ts`.
- Any ORM (Prisma/Drizzle) — overkill for one SQLite file; use `better-sqlite3` + typed
  repository functions in `db/`.
- Any second logger, HTTP client, or validation lib — Fastify/pino/zod already cover it.

## 3. Frontend (verified 2026-11-26)

| Package | Verified | Responsibility |
|---|---|---|
| `react` / `react-dom` | 19.3.1 | UI. React 19: no `forwardRef` needed for most cases; use function components. |
| `vite` | 8.4.0 | Dev server + build. Dev proxy `/api` → `http://127.0.0.1:4747`. |
| `tailwindcss` | 4.3.5 | Styling. **Tailwind v4 is CSS-first:** use `@tailwindcss/vite` plugin + `@theme` in CSS. There is no `tailwind.config.js` by default — do not scaffold v3-style config. Design tokens live in `frontend/DESIGN_SYSTEM.md`. |
| `framer-motion` | 14.14.0 | Motion (PRD name). The `motion` package (14.14.0) is the renamed successor; `framer-motion@14` still works. **Pick one:** `framer-motion` (PRD fidelity) — import from `'framer-motion'`. Do not install both. |
| `@radix-ui/react-dialog` (+ `dropdown-menu`, `tooltip`, `tabs`, `slot` as needed) | 1.3.1 (dialog) | Accessible primitives (focus trap, ARIA). Style them with the design tokens; never ship unstyled Radix. |
| `@tanstack/react-query` | 5.108.4 | Server state (folders, items, search). SSE events invalidate queries — do not duplicate server state in Zustand. |
| `zustand` | 5.1.0 | Small client state only (UI prefs, selection, palette open). |
| `lucide-react` | 1.81.0 | Icons. One icon set only. |
| `react-markdown` | 10.1.0 | Render `taste.md` previews. Safe by default (raw HTML is **not** rendered unless `rehype-raw` is added — do not add it). |

**Frontend notes for weaker models:**

- Tailwind v4 + Vite 8 + React 19 is a current stack. If scaffolding templates generate
  Tailwind v3 config, delete it and follow `frontend/DESIGN_SYSTEM.md` §2.
- No UI kit (MUI/Chakra/etc.) — the PRD requires an original identity, not a template look.
- No charting, no rich-text editor lib in v1: `taste.md` editor is a textarea + live preview
  (see `frontend/UI_UX_SPECIFICATION.md`).

## 4. Media & PDF helpers

| Package | Verified | Use |
|---|---|---|
| `pdfjs-dist` | 6.5.438 | PDF page count + first-page thumbnail (best effort). Render page 1 to canvas/PNG via Node. If it fails, item is still saved (FR-ANALYSIS-03). |
| *(none for GIF)* | — | GIF first frame via `sharp` (animated input, first page). No extra dep. |

## 5. MCP SDK API — read before coding (verified 2026-11-26)

- Install `@modelcontextprotocol/sdk@^1.32.2` (latest `1.x`). The SDK is **not deprecated**;
  a future `2.x` may target newer protocol revisions — do not upgrade mid-project without
  re-reading the SDK README + changelog.
- Server: `import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'`.
- Transports: `StreamableHTTPServerTransport` from `.../server/streamableHttp.js`,
  `StdioServerTransport` from `.../server/stdio.js`.
- **Tool registration:** `server.registerTool(name, { title, description, inputSchema, outputSchema }, handler)`.
  `inputSchema` is a **raw Zod shape** (`{ city: z.string() }`), **not** `z.object({...})`.
  The old `server.tool(name, schema, handler)` signature is deprecated — do not use it.
- **Structured output:** if you define `outputSchema`, return both `content` (human-readable
  text) and `structuredContent` (the object). See `backend/MCP_TOOL_SCHEMAS.md`.
- **Streamable HTTP:** stateless mode (`sessionIdGenerator: undefined`, new server per request)
  is the v1 default — see `backend/MCP_SPECIFICATION.md` §2. Always set
  `allowedHosts`, `allowedOrigins`, `enableDnsRebindingProtection: true`.
- **Fastify integration:** the transport needs raw Node `req`/`res`. Register the `/mcp`
  route with a passthrough body parser and use `reply.raw`. Full pattern in
  `backend/MCP_SPECIFICATION.md` §3. Do not use Express examples verbatim.
- **Handshake instructions:** pass `instructions` in the `McpServer` constructor options
  (FR-AGENT-03). Exact text in `backend/MCP_SPECIFICATION.md` §4.

## 6. Testing & tooling (verified 2026-11-26)

| Package | Verified | Use |
|---|---|---|
| `vitest` | 5.1.2 | Unit + integration (backend). Coverage on `core/` + `mcp/` ≥ 80%. |
| `playwright` | 1.65.1 | E2E dashboard checks (Session 2). Install browsers in CI only. |
| `eslint` | 10.15.0 | Lint. Flat config (`eslint.config.js`). Strict TS rules; `no-explicit-any` error (allow with comment per NFR-QUAL-01). |
| `prettier` | 3.10.1 | Format. Run `npm run format` before commit; CI checks `--check`. |
| `typescript` | 7.0.2 (see §1 warning) | Typecheck via `tsc --noEmit`. |
| GitHub Actions | — | Build + test matrix (Linux/macOS/Windows) from Session 1; full matrix in Session 3. |

## 7. npm package facts (verified 2026-11-26)

- `npm view inspiring-agent-mcp` → **404 Not Found: the name is available.** Re-verify at
  publish time. Fallback: `@<npm-username>/inspiring-agent-mcp`.
- CLI: `inspiring-agent` (`bin` entry), run via `npx inspiring-agent-mcp`.
- `files` whitelist MUST include `dist/`, `web/dist/`, `assets/`, `LICENSE`, `README.md`.
  MUST exclude `src/`, `test/`, `.agents/`, `docs/` (except shipped docs), `node_modules`.
- `postinstall` MUST NOT do heavy work (no yt-dlp download, no ffmpeg download — both are
  bundled/first-use). See `github/CONTRIBUTING_AND_RELEASE.md`.

## 8. Version pinning policy (summary)

Pin with `^` (caret) in `package.json`, commit `package-lock.json`, and never upgrade a
major version mid-session without reading its changelog + updating this file + handoff.
Full policy: `engineering/DEPENDENCY_POLICY.md`.
