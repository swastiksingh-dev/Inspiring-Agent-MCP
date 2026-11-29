## What changed and why

<!-- Short summary. Link the issue if there is one. -->

## How I tested it

<!-- Paste actual command output. Say plainly what you could NOT verify. -->

```text
npm run typecheck
npm run lint
npm test
npm run build
npx playwright test
```

## Screenshots / recordings

<!-- Required for UI changes; attach real captures, not mocks. Write "n/a" for backend-only PRs. -->

## Specs and contracts

- [ ] Behaviour changes have the matching `.agents/` spec updated in this PR.
- [ ] No REST or MCP contract change without a spec update + re-run of the affected tests.
- [ ] No new dependency without a reason, a permissive licence and a lockfile update.

## Safety checklist

- [ ] No secrets, `.env`, databases, `dist/`, `node_modules` or internal handoff docs included.
- [ ] No network call at startup; any new external call is user-triggered only.
- [ ] User-influenced paths go through `safeJoin`; writes are atomic.
- [ ] MCP agent permissions unchanged (no delete/approve/settings tools; saves go to Inbox).
- [ ] Tests use a temporary library home and never touch the real library.
- [ ] No `npm publish`, `git push` or other remote operation was run.
