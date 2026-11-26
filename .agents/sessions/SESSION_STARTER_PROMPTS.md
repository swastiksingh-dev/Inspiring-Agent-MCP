# Session Starter Prompts (copy-ready — paste into OpenCode)

> Each prompt is self-contained. Paste the one for your session. Do not edit the scope
> lines — they are the guardrails that keep weaker models on track.

## Session 1 — Foundation (backend only)

```text
You are building "Inspiring Agent MCP". Read PRD.md fully before writing code. Do ONLY
Session 1 from .agents/sessions/SESSION_1.md (backend, MCP server, analysis pipeline, tests).
Do not build the dashboard yet.

First: list the items under "Things the agent must verify" in PRD section 0 and verify each
(check npm name, MCP SDK README, port). Then show me a short plan (max 15 lines) and begin.

Follow .agents/AGENTS.md exactly: small steps, run lint + typecheck + tests after each major
piece, commit often. If anything in the PRD or .agents docs is ambiguous, ask me before guessing.
At the end write docs/SESSION_1_HANDOFF.md using .agents/sessions/HANDOFF_TEMPLATE.md.
Never claim a feature is done without implementing and testing it.
```

## Session 2 — Dashboard

```text
Continue "Inspiring Agent MCP". Read PRD.md and docs/SESSION_1_HANDOFF.md first. Do ONLY
Session 2 from .agents/sessions/SESSION_2.md: the dashboard in web/, wired to the existing API.
Follow .agents/frontend/UI_UX_SPECIFICATION.md, DESIGN_SYSTEM.md, and MOTION_DESIGN.md exactly
for design tokens, screens, and motion.

Use frontend-design care: no generic template look. Show me a plan with the component list first,
then build screen by screen, taking and checking screenshots of each screen in a browser.
Assets are placeholders for now (load all brand images via web/src/assets.ts only).
Run lint + typecheck + tests + Playwright before finishing. Write docs/SESSION_2_HANDOFF.md
using .agents/sessions/HANDOFF_TEMPLATE.md. Never claim a feature is done without testing it.
```

## Session 3 — Release

```text
Finish "Inspiring Agent MCP". Read PRD.md and both handoff docs (docs/SESSION_1_HANDOFF.md,
docs/SESSION_2_HANDOFF.md). Do ONLY Session 3 from .agents/sessions/SESSION_3.md: link download,
polish, real assets, packaging for npm, README, docs, release checklist. Do NOT run npm publish;
prepare everything and give me the exact commands.

Be strict about quality: run the full test suite, a clean-install test of the packed tarball,
the 7-step acceptance story in .agents/engineering/ACCEPTANCE_CRITERIA.md, and a final review
of .agents/engineering/SECURITY.md and PERFORMANCE.md. Report anything you could not verify,
plainly, in docs/SESSION_3_HANDOFF.md using .agents/sessions/HANDOFF_TEMPLATE.md.
```
