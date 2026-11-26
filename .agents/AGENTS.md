# Inspiring Agent MCP — Central Operating Manual for the Coding Agent

> **Audience:** the OpenCode coding agent (often a free / weaker model) building this project
> in three sessions. **Status:** authoritative. If this file conflicts with a topic doc,
> this file wins on *process*; the topic doc wins on *technical detail* within its domain.
> If either conflicts with the locked decisions in `decisions/DECISIONS_AND_ASSUMPTIONS.md`,
> the decisions file wins. If anything conflicts with `PRD.md`, see §3 below.

---

## 1. What this project is (read this first, every session)

**Inspiring Agent MCP** is a local-first creative inspiration and taste library for AI agents.
Tagline: **Give your AI agent taste.**

Users collect visual references (videos, images, GIFs, PDFs, links, notes), organise them
into unlimited-depth folders, and describe what they like/dislike in a folder-specific
`taste.md` profile. Connected AI agents access the library through **MCP** (Model Context
Protocol) over Streamable HTTP at `http://localhost:4747/mcp`, plus a stdio bridge.

**Central experience (preserve it):** a user saves a launch video into `Launch Videos/SaaS`,
writes *"I like its fast cuts, oversized typography, clean transitions and the way it ends
with a single logo"* in `taste.md`, then tells their agent *"Create a launch video for my
application using my launch video references."* The agent calls `get_taste_profile` first,
then `get_folder` for inherited taste, then `get_item` / `get_item_image` for references,
then `log_usage`. Agent-saved items land in the **Inbox** for human approval.

**One background server owns the library** (`127.0.0.1:4747`). Multiple agents connect at
once. The stdio bridge starts the server if it is not running, otherwise connects to it.
Never run one server per agent — they would fight over the port and the database.

**Privacy:** everything stays on the machine. No accounts, no telemetry, no cloud sync,
no external network calls except user-triggered link downloads and downloader updates.

---

## 2. Setup: how this pack connects to OpenCode (verified 2026-11-26)

OpenCode **does not** auto-load a folder named `.agents/`. It auto-discovers:

1. **`AGENTS.md` files** — project root first, then upward toward the home directory;
   nested `AGENTS.md` files load as the agent explores subdirectories.
   Source: https://opencode.ai/docs/instructions/
2. **`opencode.json` → `instructions`** — an array of file paths / globs / URLs loaded
   after `AGENTS.md` files. Relative paths resolve from the workspace up to the project root.

This pack therefore ships **both**:

- Root `AGENTS.md` → instructs the agent to read `PRD.md`, then `.agents/AGENTS.md`, then `.agents/INDEX.md`.
- `opencode.json.example` → copy to `opencode.json`; its `instructions` array loads every
  `.agents/**/*.md` file so the agent has full context without manual `@` mentions.

**Owner setup steps:**

```bash
# 1. Unzip the pack into the (empty) project root
unzip Inspiring-Agent-MCP-Agent-Pack.zip -d inspiring-agent-mcp
cd inspiring-agent-mcp

# 2. Activate the OpenCode config (merge if opencode.json already exists — do NOT overwrite)
cp opencode.json.example opencode.json

# 3. Open the project in OpenCode and paste the Session 1 starter prompt
#    (.agents/sessions/SESSION_STARTER_PROMPTS.md)
```

**If `opencode.json` already exists:** merge the `instructions` array and the
`mcp.inspiring-agent` entry into it. Keep existing keys. Validate JSON/JSONC syntax.
Then run `opencode mcp list` (once the server exists) to confirm registration.

**Do not promise** that providing a folder URL auto-loads every document. The mechanism
above is the verified one. If a future OpenCode version changes discovery, update this
section and `decisions/RESEARCH_NOTES.md` — do not silently change the layout.

---

## 3. Which document is authoritative?

Priority order (highest first):

1. **Locked decisions** — `decisions/DECISIONS_AND_ASSUMPTIONS.md` + the decisions in this prompt's §2
   (allow maintained dependencies; preserve the PRD stack; local-first; no accounts/telemetry;
   three sessions; one ZIP; no intermediate approvals).
2. **This file** (`.agents/AGENTS.md`) — process, honesty, and change-control rules.
3. **Topic specs** — `backend/*`, `frontend/*`, `engineering/*` for technical detail.
4. **Original PRD** (`PRD.md`, v1.0 final, 17 sections) — product goals, features, screens,
   acceptance story. The PRD is the foundation, not loose inspiration. Do not silently
   remove features from it.
5. **Current official docs** — OpenCode docs, MCP SDK README, dependency docs — only to
   verify compatibility (see `decisions/RESEARCH_NOTES.md` for what was checked).
6. **Your judgment** — for genuinely unspecified details only. Document it in the handoff.

**If two documents contradict each other:** stop, note the contradiction in the handoff,
follow the higher-priority document, and ask the owner. Never silently pick the easier one.

---

## 4. Reading order (do this, in this order)

### Every session, before writing code

1. `PRD.md` (skim §0–§3 + your session's sections; read fully in Session 1)
2. `.agents/AGENTS.md` (this file)
3. `.agents/INDEX.md`
4. `.agents/PROJECT_BRIEF.md`
5. `.agents/PRODUCT_REQUIREMENTS.md`
6. `.agents/ARCHITECTURE.md`
7. `.agents/TECH_STACK.md`
8. `.agents/DIRECTORY_STRUCTURE.md`
9. The previous session's handoff (`docs/SESSION_1_HANDOFF.md` / `SESSION_2_HANDOFF.md`) — **mandatory** in Sessions 2–3
10. Your session file: `.agents/sessions/SESSION_N.md`

### Then, by session

- **Session 1:** all of `backend/*`, plus `engineering/SECURITY.md`, `engineering/ERROR_HANDLING.md`,
  `engineering/TESTING_STRATEGY.md`, `engineering/ACCEPTANCE_CRITERIA.md`.
- **Session 2:** all of `frontend/*`, plus `backend/REST_API_SPEC.md` (the contract you consume).
- **Session 3:** `backend/MEDIA_INGESTION.md` (link download), `github/*`,
  `engineering/PERFORMANCE.md`, `engineering/DEPENDENCY_POLICY.md`.

### Reference (read when needed)

- `backend/MCP_TOOL_SCHEMAS.md` — exact Zod schemas for all 14 tools.
- `backend/DATA_MODEL.md` — exact SQLite DDL.
- `frontend/DESIGN_SYSTEM.md` — exact tokens, type scale, component specs.
- `frontend/MOTION_DESIGN.md` — exact durations/easings per animation.
- `sessions/HANDOFF_TEMPLATE.md` — copy this for your handoff doc.
- `decisions/*` — why things are the way they are; read before proposing changes.

---

## 5. How to identify the current session

- No `docs/SESSION_1_HANDOFF.md` exists → **Session 1**.
- `SESSION_1_HANDOFF.md` exists, `SESSION_2_HANDOFF.md` does not → **Session 2**.
- Both exist → **Session 3**.
- If unsure, read `.agents/sessions/IMPLEMENTATION_ROADMAP.md` and ask the owner.
- **Never** infer "Session 1 is basically done, let me start the dashboard." Finish the
  session's completion criteria (§8) or report honestly what is missing.

---

## 6. How to follow the roadmap

- Work **only** on your session's tasks, in the order given in `SESSION_N.md`.
- Each task lists: goal, scope, files/modules, tests, done criteria. Do not skip ahead.
- Work in **small steps**: implement one module → run its tests → fix → commit → next.
- Commit often with clear messages (e.g. `feat(core): add folder tree with taste inheritance`).
- If a task depends on unfinished earlier work, stop and report it. Do not stub around it silently.
- **Do not expand scope.** The PRD §2 non-goals are binding for v1: no built-in AI
  auto-descriptions, no semantic/embedding search, no cloud sync, no multi-user, no
  audio-specific features, no font/palette libraries. If you think one is needed, classify
  it as **future work** in the handoff — do not build it.

---

## 7. Architectural decisions you MUST NOT change casually

These are locked. Changing any of them requires owner approval + a new entry in
`decisions/DECISIONS_AND_ASSUMPTIONS.md` explaining why.

| # | Decision | Why |
|---|---|---|
| 1 | One server, `127.0.0.1:4747`, owns the library; stdio bridge connects/starts it | Avoids port + DB fights between agents |
| 2 | MCP Streamable HTTP at `/mcp` **and** stdio bridge (`--stdio`) | Agents differ; both transports required |
| 3 | Plain files on disk + rebuildable SQLite index + `item.json` sidecars | Portable, inspectable, recoverable |
| 4 | Folders on disk mirror categories; every folder has `taste.md` | The taste-inheritance model depends on it |
| 5 | Agent saves → **Inbox** (`status=inbox`) by default | Human approval gate; core safety feature |
| 6 | No built-in AI model; analysis is deterministic (ffmpeg/sharp) | v1 non-goal; keeps it local + free |
| 7 | yt-dlp downloaded on first use into `tools/`, isolated in one module | Keeps npm package small; swappable when sites change |
| 8 | Port 4747 fixed; if busy, fail with a clear error — never silently switch | Predictable agent connection URL |
| 9 | No telemetry, no accounts, localhost-only, Origin/Host validation | Privacy + DNS-rebinding protection |
| 10 | Stack in `TECH_STACK.md` (Fastify, MCP SDK, better-sqlite3, React/Vite, etc.) | Consistency for weaker models; verified versions |

**Dependencies:** lightweight, maintained deps are allowed (owner decision). Do not add a
dependency without checking `engineering/DEPENDENCY_POLICY.md`, and never replace a locked
dependency (e.g. swap Fastify for Express, better-sqlite3 for another DB) without approval.

---

## 8. How to test changes (mandatory)

- **After every major piece:** run the relevant tests (`npm test`, `npm run lint`, `npm run typecheck`).
- **Session 1:** unit tests for `core/` + integration tests that start the server and call
  **every** MCP tool via the MCP SDK client. Target: 80%+ coverage on `core/` and `mcp/`.
- **Session 2:** Playwright end-to-end checks (onboarding, create folder, upload, edit
  `taste.md`, approve inbox item) + Lighthouse accessibility 90+.
- **Session 3:** full suite + clean-install test of the packed tarball + the 7-step
  acceptance story in `engineering/ACCEPTANCE_CRITERIA.md`.
- **Never** write "tests pass" unless you ran them and saw the output. Paste the actual
  command + result summary into the handoff. If a test cannot run (e.g. no ffmpeg in CI),
  say so explicitly and record it as a known issue.

---

## 9. How to update documentation

- **Code and docs must agree.** If you change behaviour, update the relevant spec in the
  same session (or record the drift in the handoff as a known issue — never leave it silent).
- **Handoff docs** live in the built repo at `docs/SESSION_N_HANDOFF.md`. Use
  `sessions/HANDOFF_TEMPLATE.md`. The next session reads it first.
- **Decisions:** any deviation from §7 or from a spec goes in
  `decisions/DECISIONS_AND_ASSUMPTIONS.md` (append, never rewrite history) + the handoff.
- **README** (`github/README_SPECIFICATION.md`) is written in Session 3 from the *real*
  implemented product. Never claim features exist before they do.

---

## 10. Honesty rules (read carefully)

- **Never claim a feature is finished without implementing and testing it.**
- **Never invent** tool outputs, API behaviour, test results, screenshots, or metrics.
- **Never silently replace** dependencies or architecture.
- **Preserve existing working functionality.** Refactors must keep tests green.
- If something is **incomplete, broken, or unverified**, say so plainly in the handoff
  under *Known issues* with exact reproduction steps. An honest "not done" is a success;
  a fake "done" is a failure.
- If the PRD/specs are **ambiguous or look wrong**, stop and ask the owner before guessing.
  Record the question + answer in the handoff so the next session benefits.
- Report **exact commands** you ran and their **actual outcomes**. "I ran `npm test`: 42 passed"
  is acceptable only if true.

---

## 11. Session workflow checklist (every session)

- [ ] Read §4 reading order + previous handoff (Sessions 2–3)
- [ ] Verify the PRD §0 "must verify" items relevant to your session (npm name, MCP SDK API, port)
- [ ] Show the owner a short plan (max ~15 lines) before coding
- [ ] Implement in small steps; test after each major piece; commit often
- [ ] Run `npm run lint`, `npm run typecheck`, `npm test` before finishing
- [ ] Write `docs/SESSION_N_HANDOFF.md` (completed / remaining / known issues / tests / exact next steps)
- [ ] Summarise honestly to the owner: what works, what does not, what to test manually

**End of manual.** Start with `.agents/INDEX.md`.
