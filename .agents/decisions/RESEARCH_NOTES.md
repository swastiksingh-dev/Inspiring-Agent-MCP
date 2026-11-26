# Research Notes — Inspiring Agent MCP Agent Pack

> **Purpose:** what was verified, from which sources, and what was deliberately NOT researched.
> **Date:** 2026-11-26. **Budget:** small by design (owner free-tier constraint).
> **Rule:** Session 1 re-verifies the PRD §0 items; Session 3 re-verifies README snippets.
> Anything below marked "verify at build time" is NOT a guarantee.

## 1. OpenCode instruction discovery — VERIFIED

- **Source:** https://opencode.ai/docs/instructions/ (fetched 2026-11-26).
- **Findings:**
  - OpenCode auto-discovers `AGENTS.md` (project root, then upward toward home; nested
    `AGENTS.md` load as the agent explores subdirectories). `CLAUDE.md` is a fallback only
    when no `AGENTS.md` exists in that directory.
  - `opencode.json` → `instructions` array loads additional files/globs/URLs **after**
    `AGENTS.md` files. Relative paths resolve from workspace up to project root.
  - A folder named `.agents/` is **not** auto-loaded. Hence this pack's root `AGENTS.md`
    (router) + `opencode.json.example` (`instructions` globs for `.agents/**/*.md`).
- **Implication:** the 5-step setup in the pack README is the verified minimal-effort path.
  Do not claim folder-URL auto-loading.

## 2. OpenCode MCP configuration — VERIFIED (shape), re-verify at Session 3

- **Sources:** OpenCode docs mirrors + `opencode mcp` CLI docs (2026-11-26).
- **Findings:** config under `mcp` key in `opencode.json` / `opencode.jsonc`
  (global `~/.config/opencode/opencode.json` or project root; project wins on conflict).
  Local: `{ "type": "local", "command": ["npx", "-y", "pkg"], "environment": {}, "enabled": true }`.
  Remote: `{ "type": "remote", "url": "https://…/mcp", "enabled": true, "timeout": 30000 }`.
  `type` is required on every entry. Check with `opencode mcp list`.
- **Caveat:** some third-party guides mention an OpenCode 2 `mcp.servers` nesting.
  The official-shape `mcp` key is used in this pack. **Session 3 MUST** re-verify against
  the installed OpenCode version's docs before finalising README snippets.
- **Pack snippet:** `opencode.json.example` uses the remote shape for
  `http://localhost:4747/mcp` (the PRD endpoint). Stdio alternative: `npx inspiring-agent-mcp --stdio`.

## 3. MCP SDK API — VERIFIED (1.x shape)

- **Sources:** `@modelcontextprotocol/sdk` docs/examples + npm (2026-11-26).
- **Findings:** `McpServer` from `…/server/mcp.js`; `StreamableHTTPServerTransport` from
  `…/server/streamableHttp.js`; `StdioServerTransport` from `…/server/stdio.js`.
  `server.registerTool(name, { title, description, inputSchema (raw Zod shape), outputSchema }, handler)`.
  Old `server.tool()` is deprecated. Stateless mode: `sessionIdGenerator: undefined`.
  DNS-rebinding options: `allowedHosts`, `allowedOrigins`, `enableDnsRebindingProtection`.
  Handshake `instructions` via `McpServer` constructor options.
- **Implication:** `MCP_SPECIFICATION.md` + `MCP_TOOL_SCHEMAS.md` are written to this API.
  Session 1 MUST read the installed SDK README (version may have moved) and adapt if needed.

## 4. Dependency versions — VERIFIED via `npm view` (2026-11-26)

| Package | Verified | Package | Verified |
|---|---|---|---|
| `@modelcontextprotocol/sdk` | 1.32.2 | `react` | 19.3.1 |
| `fastify` | 5.12.8 | `vite` | 8.4.0 |
| `better-sqlite3` | 13.2.0 | `tailwindcss` | 4.3.5 |
| `zod` | 4.6.7 | `framer-motion` / `motion` | 14.14.0 |
| `sharp` | 0.35.5 | `@radix-ui/react-dialog` | 1.3.1 |
| `ffmpeg-static` | 5.3.0 | `@tanstack/react-query` | 5.108.4 |
| `ffprobe-static` | 3.1.0 | `zustand` | 5.1.0 |
| `pino` | 10.4.0 | `lucide-react` | 1.81.0 |
| `archiver` | 8.0.0 | `vitest` | 5.1.2 |
| `unzipper` | 0.12.5 | `playwright` | 1.65.1 |
| `chokidar` | 6.0.0 | `typescript` | 7.0.2 (see D-15) |
| `@fastify/multipart` | 10.1.9 | `eslint` / `prettier` | 10.15.0 / 3.10.1 |
| `@fastify/static` | 11.0.0 | `pdfjs-dist` | 6.5.438 |
| `react-markdown` | 10.1.0 | `yt-dlp-exec` | 1.0.2 (rejected — see below) |

- **npm name:** `npm view inspiring-agent-mcp` → **404 Not Found (available)**. Re-verify at publish.
- **Node in sandbox:** v20.20.2 / npm 10.8.2 (matches `engines: >=20`).
- **Rejected:** `yt-dlp-exec` (bundles binary; PRD requires first-use download into `tools/`).

## 5. UI/UX & MCP-server references — DELIBERATELY MINIMAL

Per the research budget: no broad market research, no repo browsing, no comparison reports.
- **UI/UX:** Claude's app taken as the owner-specified interaction-quality reference
  (transitions/motion restraint); no second product studied. Original identity per PRD §10.1.
- **MCP servers:** no existing servers studied in depth. The design follows the official
  SDK patterns (§3 above) + PRD §9 tool list. Session 1's SDK-client test is the proof.
- **What this means:** if a pattern here looks unusual, it is because it follows the PRD +
  official SDK, not because it was copied from a reference implementation. That is intentional.

## 6. What was NOT researched (and why)

- Claude Code / Cursor MCP config formats (deferred to Session 3 — verify then).
- Alternative frameworks/libraries (stack is PRD-locked; no need to compare).
- Competitor products, pricing, or market data (out of scope for this pack).
- yt-dlp internals beyond the PRD's module-isolation requirement (Session 3 implements it).

## 7. Sources

- https://opencode.ai/docs/instructions/ (OpenCode AGENTS.md discovery + `instructions`)
- OpenCode MCP config docs (`opencode.json` `mcp` key, local/remote shapes, `opencode mcp list`)
- `@modelcontextprotocol/sdk` server docs (registerTool, Streamable HTTP, stdio, instructions)
- npm registry (`npm view <pkg> version` for every package in §4)
- `PRD.md` v1.0 final (product source of truth — included in this pack)
