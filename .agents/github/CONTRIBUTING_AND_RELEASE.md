# GitHub — Contributing & Release

> **Purpose:** CONTRIBUTING, SECURITY, templates, versioning, and the exact publish flow.
> **Written in:** Session 3. **Rule:** the agent prepares everything; the **owner** publishes.

## 1. CONTRIBUTING.md (outline — expand in Session 3)

- Setup: Node 20+, `npm install`, `npm run dev` (server + web), `npm test`, `npm run lint`.
- Workflow: branch → small PRs → lint/typecheck/tests green → handoff-style PR description
  (what changed, how tested, known issues). Follow `.agents/AGENTS.md` honesty rules.
- Code rules: strict TS, no `any` without comment, small modules, JSDoc on core exports,
  SQL only in `db/repos.ts`, MCP handlers thin. (Mirrors NFR-QUAL-01.)
- Docs: behaviour changes update specs in the same PR.

## 2. SECURITY.md (repo-level)

- Supported versions (latest minor only), how to report (GitHub private vulnerability reporting
  or email — owner fills in), response expectations, scope (localhost app: report traversal,
  rebinding, injection, unsafe rendering). No bug bounty in v1 — say so plainly.

## 3. Issue & PR templates (`.github/`)

- **Bug:** steps to reproduce, expected vs actual, OS/Node version, logs (redacted), library size.
- **Feature:** problem, proposed solution, non-goal check (is it a PRD §2 non-goal?).
- **PR template:** what/why, tests run (paste output), screenshots for UI, spec files updated.

## 4. Versioning & changelog

- `package.json` version `1.0.0` at first publish. Semantic versioning after.
  Manual versioning (PRD §5 allows changesets *or* manual — pick manual for v1, record in handoff).
- `CHANGELOG.md`: `## [1.0.0] - YYYY-MM-DD` with Added/Changed/Fixed sections from real work.
  Never backfill fake history.

## 5. npm packaging checklist (Session 3)

- [ ] `files` whitelist: `dist/`, `web/dist/`, `assets/`, `LICENSE`, `README.md` only.
- [ ] `bin: { "inspiring-agent": "dist/cli.js" }`, `engines: { "node": ">=20" }`,
      `repository`, `keywords`, `license: "MIT"`.
- [ ] `postinstall`: **nothing heavy** (no downloads). Build is pre-publish (`prepack`/`prepare`).
- [ ] `npm pack --dry-run` inspected (no `src/`, `test/`, `.agents/`, `node_modules`, DBs).
- [ ] Tarball clean-install test passes (ACCEPTANCE_CRITERIA.md §1).

## 6. Release checklist (owner executes — agent only prepares `docs/RELEASE_CHECKLIST.md`)

```bash
npm login
npm publish --access public        # from the built repo root
# GitHub: create release v1.0.0, upload tarball, set social preview (assets/social-preview.png)
# Verify: npx inspiring-agent-mcp on a clean machine; dashboard at http://localhost:4747
```

- Tag `v1.0.0` in git. Announce (optional). The agent MUST NOT run these commands.
