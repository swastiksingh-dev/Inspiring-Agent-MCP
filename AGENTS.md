# Inspiring Agent MCP — Start Here (OpenCode entrypoint)

You are building **Inspiring Agent MCP** — a local-first creative inspiration / taste
library for AI agents. Tagline: *Give your AI agent taste.*

**This file is auto-discovered by OpenCode.** Its only job is to route you to the
full documentation. Do not implement anything from this file alone.

## Mandatory first actions (in order)

1. Read `PRD.md` (project root) — the original PRD v1.0 final, 17 sections.
2. Read `.agents/AGENTS.md` — the central operating manual. **Follow it over this file.**
3. Read `.agents/INDEX.md` — the map of all documentation and the reading order.
4. Identify the current session (1, 2 or 3) from `.agents/sessions/IMPLEMENTATION_ROADMAP.md`
   and from any existing `docs/SESSION_*_HANDOFF.md` in the repo. If no handoff exists, you are in **Session 1**.
5. Read the session file for your session (`.agents/sessions/SESSION_1.md` etc.) and its starter prompt
   in `.agents/sessions/SESSION_STARTER_PROMPTS.md`. Paste/use that prompt as your task definition.
6. Read the topic docs relevant to your session (see the reading order in `.agents/INDEX.md`).

## Non-negotiable rules (summary — full rules in `.agents/AGENTS.md`)

- Build **only** the current session's scope. Do not start the next session early.
- Never claim a feature is finished without implementing **and testing** it.
- Never invent tool outputs, API behaviour, or test results. If you did not run it, say so.
- Do not silently replace dependencies, architecture, ports, or storage layout.
- Local-first, private, no accounts, no telemetry. Bind `127.0.0.1:4747` only.
- Agent saves go to the **Inbox** for approval by default. No exceptions without owner approval.
- Run lint + tests before ending any session. Write the handoff doc at the end.
- If the docs are ambiguous or contradictory, **stop and ask** instead of guessing.

## Quick reference

| Need | Read |
|---|---|
| What to build | `.agents/PRODUCT_REQUIREMENTS.md` |
| How it fits together | `.agents/ARCHITECTURE.md` |
| Exact stack + versions | `.agents/TECH_STACK.md` |
| MCP tools (14) | `.agents/backend/MCP_SPECIFICATION.md` + `MCP_TOOL_SCHEMAS.md` |
| Database + storage | `.agents/backend/DATA_MODEL.md` + `STORAGE_AND_FILESYSTEM.md` |
| UI / motion | `.agents/frontend/UI_UX_SPECIFICATION.md` + `MOTION_DESIGN.md` |
| Security | `.agents/engineering/SECURITY.md` |
| Done criteria | `.agents/engineering/ACCEPTANCE_CRITERIA.md` |

**Owner setup:** unzip this pack at the project root, copy `opencode.json.example` to
`opencode.json`, open the project in OpenCode, paste the Session 1 starter prompt.
Full setup guide: `.agents/AGENTS.md` §2.
