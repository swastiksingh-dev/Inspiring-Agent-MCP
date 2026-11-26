# Decisions & Assumptions — Inspiring Agent MCP

> **Purpose:** locked decisions, assumptions, and open uncertainties with recommended resolutions.
> **Rule:** append-only. Never rewrite history — add a new dated entry when a decision changes.
> **Priority:** this file + the owner decisions below outrank the PRD on conflicts (AGENTS.md §3).

## 1. Owner decisions (locked — from the commissioning prompt)

| # | Decision | Effect on this pack |
|---|---|---|
| D-01 | Allow carefully selected, lightweight, maintained dependencies. No zero-dependency rule. | `TECH_STACK.md` + `DEPENDENCY_POLICY.md` |
| D-02 | Preserve the PRD stack unless a technically important incompatibility requires an explained adjustment. | Stack preserved; adjustments documented in §3 below |
| D-03 | Local-first and private. No accounts, no telemetry. | `SECURITY.md`, `ARCHITECTURE.md` |
| D-04 | Three OpenCode sessions. | `sessions/*` (exactly three) |
| D-05 | Limited external research (conserve free-tier usage). | `RESEARCH_NOTES.md` (small, targeted) |
| D-06 | Complete ZIP in one session; no intermediate approvals. | This pack |
| D-07 | PRD is the foundation, not loose inspiration. No silent feature removal. | `PRODUCT_REQUIREMENTS.md` traceability |
| D-08 | v1 non-goals binding (no built-in AI descriptions, embeddings, cloud sync, multi-user, audio). | `PROJECT_BRIEF.md` §6, `AGENTS.md` §6 |

## 2. Product decisions (from PRD §3 — locked)

| # | Decision |
|---|---|
| D-09 | Name `Inspiring Agent MCP`; npm `inspiring-agent-mcp`; CLI `inspiring-agent` |
| D-10 | `http://127.0.0.1:4747` fixed; MCP Streamable HTTP at `/mcp` + stdio bridge (`--stdio`) |
| D-11 | One background server owns the library; bridge starts it if not running |
| D-12 | Plain files + SQLite index + `item.json` sidecars; DB rebuildable via rescan |
| D-13 | No built-in auto-descriptions; agent saves → Inbox by default |

## 3. Technical decisions made by this pack (for unspecified details)

| # | Decision | Rationale | Status |
|---|---|---|---|
| D-14 | MCP Streamable HTTP in **stateless** mode (fresh server per request) | Simplest correct model for single-user local server; no session cleanup; OpenCode supports it. Stateful fallback documented. | Recommended — Session 1 proves with SDK client test |
| D-15 | TypeScript **^5.9** (not latest 7.x) unless Session 1 proves 7.x tooling works | `npm view` showed TS 7.0.2 (native port); high breakage risk for ESLint/Vite. Session 1 MUST try latest first, pin 5.9 on breakage, record it. | Open — Session 1 decides + records |
| D-16 | `framer-motion@14` (not `motion` package) | PRD fidelity; both are 14.14.0. Install one only. | Locked for v1 |
| D-17 | Tailwind **v4 CSS-first** (`@tailwindcss/vite`, `@theme` in CSS) | Verified latest is 4.3.5; v3 config templates would be wrong. | Locked |
| D-18 | `@types/node` matched to runtime major (`^20.x`), not latest types | Types must match `engines: node>=20`. | Locked |
| D-19 | No `@fastify/cors` wildcard; no `@fastify/helmet` in v1 | Localhost + Origin/Host guard is the defence; helmet unjustified. Revisit in Session 3 review. | Locked |
| D-20 | `pdfjs-dist` for PDF page count/thumbnail | Maintained; `pdf-parse` lineage is stale. Best-effort only. | Locked |
| D-21 | `react-markdown` without `rehype-raw` for all Markdown rendering | Safe by default (no raw HTML execution). | Locked |
| D-22 | Single FIFO analysis worker (concurrency 1) | Predictable CPU on laptops; simplest correct queue. | Locked |
| D-23 | `crypto.randomUUID()` for IDs; no UUID dep | Node built-in; no need to add a package. | Locked |
| D-24 | Router: pick React Router **or** hash routing in Session 2, record choice | Either works same-origin; decision deferred to Session 2 with handoff note. | Open — Session 2 decides |
| D-25 | Manual versioning (not changesets) for v1 | Simpler for a single-maintainer project; PRD allows either. | Locked |

## 4. Assumptions (if wrong, update this file + handoff)

- A-01: Target machines have Node 20+ and ~1 GB free disk for fixtures/artefacts.
- A-02: ffmpeg-static/ffprobe-static prebuilt binaries work on macOS/Windows/Linux CI
  (Session 3 matrix proves it; fallback is documented system-ffmpeg lookup — not yet needed).
- A-03: OpenCode remote MCP (`type: "remote"`, `url`) works against stateless Streamable HTTP
  (Session 1 integration test + owner manual test after Session 1 prove it).
- A-04: X/YouTube downloads via yt-dlp are best-effort (sites change); manual upload is the
  guaranteed path. README disclaimer covers copyright/terms.
- A-05: 2 GB default upload limit + 12-frame cap keeps analysis artefacts reasonable on laptops.

## 5. Open uncertainties (do not pretend these are verified)

- U-01: Claude Code / Cursor MCP config shapes — **not verified** in this pack (research budget).
  Session 3 MUST verify against current docs before writing README snippets.
- U-02: MCP SDK 2.x (future) may change transports — v1 pins `^1.32.2`. Do not upgrade mid-project.
- U-03: `@fastify/multipart` peer range vs installed Fastify major — verify at install time.
- U-04: `lucide-react` 1.x API (verified version 1.81.0; icon names may have changed) — check
  the installed version's icon list in Session 2; do not assume 0.x names.
- U-05: Vitest 5 / Playwright 1.65 APIs — verified versions only; follow installed READMEs.

## 6. Change log (append-only)

- 2026-11-26: Pack v1.0 created. Decisions D-01…D-25 recorded. No implementation yet.
- 2026-11-26 (Session 1): D-18 adjusted. `@types/node` set to `^24` instead of `^20`.
  Reason: verified install conflict — `vitest@5.1.2` has peer `peerOptional @types/node@"^22 || >=24"`;
  `npm install` failed with ERESOLVE under `^20`. Local runtime is Node v24.22.3 and the
  package `engines` remains `>=20`, so types now match the actual dev runtime. CI keeps
  Node 20 and 22 jobs (types are compile-time only). No owner approval needed: D-18 is a
  pack technical decision (§3), not an owner-locked §7 decision. TypeScript pinned to `^5.9`
  per D-15 because `typescript-eslint@8.74.0` declares peer `typescript <6.1.0` (TS 7 breaks
  the lint toolchain).
