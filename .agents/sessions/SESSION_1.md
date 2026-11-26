# Session 1 — Foundation, Library Core, MCP Server, Analysis (Backend Only)

> **Goal:** a working server that an agent can use through MCP, with **no dashboard yet**.
> **Read first:** `.agents/AGENTS.md` §4 order + `backend/*` + `engineering/SECURITY.md`,
> `ERROR_HANDLING.md`, `TESTING_STRATEGY.md`, `ACCEPTANCE_CRITERIA.md`.
> **Starter prompt:** `SESSION_STARTER_PROMPTS.md` (Session 1). Paste it into OpenCode.

## 1. Scope (exact)

**In scope:** repo scaffold, config, SQLite + migrations + FTS, core library (folders/items/
taste/sidecars/rescan/trash), upload ingest, analysis pipeline + job queue, REST API + SSE,
MCP server (14 tools + 3 resources + prompt + stdio bridge), security guards, unit +
integration tests, CI (Linux), handoff doc.

**Out of scope (do NOT build):** `web/` dashboard (serve a placeholder page at `/` only),
link download / yt-dlp (Session 3), npm packaging/publish, README, brand assets, light theme UI.

## 2. Ordered tasks

1. **Scaffold:** TypeScript (strict), ESLint flat config, Prettier, Vitest, `package.json`
   (`bin: inspiring-agent`, `engines: node>=20`, MIT `LICENSE`, `.gitignore`), CI workflow.
   Verify PRD §0 items first: npm name availability, MCP SDK README/API, port 4747.
   Show the owner a ≤15-line plan, then begin.
2. **Config:** home dir (`--home` / `INSPIRING_AGENT_HOME` / `~/InspiringAgent`), fixed port
   4747 (fail clearly if busy), env vars, Pino logging. (`SERVER_ARCHITECTURE.md` §3.)
3. **Database:** schema + migrations + FTS exactly per `DATA_MODEL.md`. WAL, FK, indexes.
4. **Core library:** folders (create/rename/move/trash/reorder), items, tags, ratings,
   `taste.md` auto-creation + inheritance, sidecar `item.json`, rescan, backup (zip).
   (`STORAGE_AND_FILESYSTEM.md`, `DATA_MODEL.md` invariants.)
5. **Ingest (upload only):** multipart endpoint, type/size/name validation, safe paths,
   atomic writes, per-file results. (`MEDIA_INGESTION.md` §1–§2.)
6. **Analysis pipeline + queue:** images (sharp), videos (ffprobe/scene/frames/contact sheet),
   GIFs, PDFs best-effort, retries, SSE progress, `analysis.json`. (`MEDIA_ANALYSIS_PIPELINE.md`.)
7. **REST API + SSE:** every endpoint in `REST_API_SPEC.md` + `/api/events` hub.
   Placeholder page at `/` (health link only — no dashboard).
8. **MCP server:** all 14 tools, 3 resources, `use_my_taste` prompt, handshake instructions,
   Streamable HTTP at `/mcp`, stdio bridge (start-if-not-running). (`MCP_SPECIFICATION.md`,
   `MCP_TOOL_SCHEMAS.md`.)
9. **Security:** localhost bind, Origin/Host checks, traversal tests, safe Markdown (API-level).
   (`SECURITY.md` checklist + 7 tests.)
10. **Tests:** unit (core/db/paths/validate) + integration (server + MCP SDK client calling
    **every** tool) + fixtures. Coverage ≥ 80% on `core/` + `mcp/`.

## 3. Expected files/modules

`package.json`, `tsconfig.json`, `eslint.config.js`, `src/cli.ts`, `src/config.ts`,
`src/server/*`, `src/mcp/*`, `src/core/*`, `src/db/*`, `src/analysis/*`,
`src/ingest/upload.ts` + `validate.ts`, `test/{fixtures,unit,integration}/*`,
`.github/workflows/ci.yml`, `docs/SESSION_1_HANDOFF.md`. (Full map: `DIRECTORY_STRUCTURE.md`.)

## 4. Testing instructions

- After each major piece: `npm run lint && npm run typecheck && npm test`.
- Integration harness per `TESTING_STRATEGY.md` §3 (ephemeral port + temp home + SDK client).
- Manual smoke: `npx tsx src/cli.ts` → `curl /api/health` → MCP Inspector or SDK script
  calling `get_taste_profile` → create folder → upload `test/fixtures/sample.mp4` →
  assert frames/contact sheet → `search_items` → agent `save_item` → Inbox → REST approve.
- Record exact commands + outputs in the handoff. Never invent results.

## 5. Dependencies on previous work

None (first session). Depends only on this pack + PRD + verified stack (`TECH_STACK.md`).

## 6. Completion criteria (all must hold)

- [ ] Server starts on 4747; busy port → clear error, exit non-zero.
- [ ] MCP client test passes for every tool/resource/prompt (see ACCEPTANCE_CRITERIA.md §2).
- [ ] Uploaded sample video yields key frames + contact sheet + colors; search finds it.
- [ ] Agent save lands in Inbox; REST approve moves it to a folder.
- [ ] Security suite green; lint + typecheck + coverage gates green.
- [ ] `docs/SESSION_1_HANDOFF.md` written with completed/remaining/known-issues/tests/next-steps.

## 7. Handoff requirements

Use `HANDOFF_TEMPLATE.md`. MUST include: PRD §0 verification results, exact test commands +
outputs, known issues with reproduction steps, and precise next steps for Session 2
(including any REST contract notes). Session 2 reads this first — write it for a stranger.
