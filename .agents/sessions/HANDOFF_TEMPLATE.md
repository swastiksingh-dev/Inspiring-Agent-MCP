# Session N Handoff — Inspiring Agent MCP

> Copy this file to `docs/SESSION_N_HANDOFF.md` and fill it in. The next session reads
> this first. Be honest: an accurate "not done" helps; a fake "done" breaks everything.
> Never invent test results — paste actual commands + outputs.

**Session:** N (1 / 2 / 3) · **Date:** YYYY-MM-DD · **Agent/model:** (what ran this session)

## 1. Completed (with evidence)

- [ ] Task … — evidence: file(s) + test/command output
- [ ] …

## 2. Remaining / not done (plainly)

- Task … — why not done, what is needed, who should do it (this session / next / owner)

## 3. Known issues

| # | Issue | Reproduction | Severity | Workaround |
|---|---|---|---|---|
| 1 | … | exact steps | high/med/low | … |

## 4. Tests run (exact commands + actual results)

```bash
npm run lint        # result: …
npm run typecheck   # result: …
npm test            # result: … passed, … failed (paste summary)
# Session 2: npm run test:e2e + Lighthouse scores + screenshots attached
# Session 3: CI URLs + stress numbers + clean-install log
```

## 5. Decisions & deviations

- Any deviation from `.agents/` specs or locked decisions (AGENTS.md §7):
  what changed, why, owner approval (yes/no), spec file updated (yes/no).
- PRD §0 verification results (Session 1): npm name, MCP SDK API, port — what was found.

## 6. How to run it now

```bash
# exact commands to start + verify (server, dashboard, MCP)
```

## 7. Exact next steps (for the next session)

1. Read this handoff + `.agents/sessions/SESSION_(N+1).md` first.
2. … (numbered, concrete, in order — include files to read and first commands to run)

## 8. Contract notes (if REST/MCP changed)

- Endpoints/tools added/changed/removed + spec files updated + tests re-run (yes/no).
