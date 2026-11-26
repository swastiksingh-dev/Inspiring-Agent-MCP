# Implementation Roadmap — 3 Sessions

> **Purpose:** the whole build at a glance. Each session has its own file with tasks,
> files, tests, and completion criteria. **Rule:** exactly three sessions. No session
> expands into the next. **Source:** PRD §14 (improved boundaries, same division).

## At a glance

| Session | Goal | Builds | Explicitly does NOT build |
|---|---|---|---|
| **1 — Foundation** | Working server an agent can use via MCP. No dashboard yet. | Scaffold, config, DB, core, ingest (upload), analysis, REST, MCP, security, tests | `web/` dashboard, link download, packaging |
| **2 — Dashboard** | Full premium UI wired to the Session 1 API. | Vite/React app, design system, 8 screens, motion, responsive, a11y, Playwright | Link download, npm packaging, README |
| **3 — Release** | Release-ready project. | yt-dlp module, polish, real assets, packaging, CI matrix, README, docs, release checklist | `npm publish` (owner does it), any v2 features |

## Dependencies between sessions

```text
Session 1 ──(REST + MCP contracts, handoff)──▶ Session 2 ──(UI + assets hooks)──▶ Session 3
   │                                                │
   └─ upload ingest (no links)                      └─ placeholder assets via assets.ts
Session 3 needs: Session 1 analysis/queue + Session 2 settings/backup UI hooks.
```

- **Session 2 MUST NOT change** Session 1 REST/MCP contracts without updating
  `REST_API_SPEC.md` + `MCP_TOOL_SCHEMAS.md` and re-running Session 1 tests.
- **Session 3 MUST NOT** refactor Session 1/2 architecture. Polish + packaging only,
  plus the isolated link-download module.

## Session rules (every session — from PRD §14)

1. Read the PRD + this pack's reading order (`.agents/AGENTS.md` §4) + previous handoff.
2. Work in small steps; run lint + tests after each major piece; commit often.
3. At the end, write `docs/SESSION_N_HANDOFF.md` (see HANDOFF_TEMPLATE.md).
4. Do not start the next session's work early.
5. If anything is unclear or looks wrong, stop and ask instead of guessing.
6. Never claim done without tests. Report incomplete work honestly.

## Risks & mitigations (PRD §16)

| Risk | Mitigation (where) |
|---|---|
| yt-dlp breaks when X/YouTube change | Isolated module + Update button + manual upload always works (Session 3) |
| Free models cannot see images/video | Contact sheet + descriptions + taste.md (Session 1 analysis, Session 2 UI) |
| Port 4747 busy | Clear error, no silent switch (Session 1) |
| Large videos slow analysis | Background queue + progress + retry (Session 1) |
| Agents differ in MCP config formats | Verify vs docs; ship HTTP + stdio (Session 1 + README Session 3) |
| Copyright of downloaded media | Local personal use; README disclaimer (Session 3) |
| Scope creep | Non-goals binding; roadmap features stay future work (all sessions) |

## Between sessions (owner's job — from PRD §14)

- After Session 1: test the MCP in OpenCode yourself; check it feels right for the agent.
- During Session 2: generate the brand assets (PRD §11 prompts in `github/BRAND_ASSETS.md`).
- After Session 3: publish to npm yourself; create the GitHub release.
