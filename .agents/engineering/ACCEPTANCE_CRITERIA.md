# Engineering — Acceptance Criteria

> **Purpose:** the definition of "v1 is done". **Source:** PRD §15 (7-step story) + §14 done criteria.
> **Rule:** every item is pass/fail. Record evidence (commands, screenshots, scores) in handoffs.

## 1. The 7-step launch-video story (PRD §15) — the release gate

Run on a clean machine (fresh `homeDir`, packed tarball install). All seven must pass smoothly:

1. `npx inspiring-agent-mcp` starts; dashboard opens at `http://localhost:4747`.
2. Create `Launch Videos / SaaS`; edit its `taste.md` (autosave + preview work).
3. Paste an X link **or** upload a video; key frames + colors appear; add description + "why I like it".
4. Connect OpenCode (remote MCP `http://localhost:4747/mcp`); prompt: *"Use my launch video
   references and make a new launch video for my app."*
5. Activity feed shows the agent reading taste profile → folder → item (in that order).
6. Agent saves its result; it appears in the Inbox; user approves it into a folder.
7. Usage history shows the reference was used; user marks it good; item shows "used N, M good".

**Evidence required:** step-by-step log + Activity feed screenshot + Inbox screenshot in the
Session 3 handoff. Any step needing a workaround = fail (record as known issue).

## 2. Session 1 done criteria (backend)

- [ ] `npx tsx src/cli.ts` starts on 4747; busy port → clear error (no silent switch).
- [ ] Test MCP client: taste profile → create folder → upload sample video → key frames +
      contact sheet exist → search finds it → agent save lands in Inbox → REST approve works.
- [ ] All 14 tools + 3 resources + prompt covered by integration tests; all green.
- [ ] Security suite (SECURITY.md §5) green. Lint + typecheck + coverage gates green.
- [ ] `docs/SESSION_1_HANDOFF.md` written (completed / remaining / known issues / tests / next steps).

## 3. Session 2 done criteria (dashboard)

- [ ] Full flow in browser without terminal: onboard → upload → organise → taste edit →
      inbox approve → moodboard → settings/backup. No console errors.
- [ ] All 8 screens implemented per UI_UX_SPECIFICATION.md; screenshots in handoff.
- [ ] Motion per MOTION_DESIGN.md; reduced-motion (both sources) verified; 60 fps spot-check.
- [ ] Lighthouse accessibility ≥ 90; keyboard walkthrough + screen-reader pass (ACCESSIBILITY.md §6).
- [ ] Playwright suite green (onboarding, folder, upload, taste, inbox).
- [ ] `docs/SESSION_2_HANDOFF.md` written.

## 4. Session 3 done criteria (release)

- [ ] Link download works (mocked + real where possible); errors + fallback verified per type.
- [ ] Real brand assets dropped in (`github/BRAND_ASSETS.md` checklist); placeholders gone.
- [ ] `npm pack` tarball installs + runs on a clean folder (fresh-machine simulation).
- [ ] CI green on Linux/macOS/Windows; stress test numbers recorded vs PERFORMANCE.md budgets.
- [ ] README complete per `github/README_SPECIFICATION.md` (real screenshots, no fake badges).
- [ ] `docs/RELEASE_CHECKLIST.md` ready for the owner to follow (publish commands included,
      **not** executed by the agent).
- [ ] 7-step story (§1) passes. `docs/SESSION_3_HANDOFF.md` written.

## 5. Per-feature acceptance (spot-check list)

- Rescan after deleting `index.db` rebuilds identical counts (FR-LIB-08).
- Backup → wipe library → restore → counts + taste files identical (FR-PRODUCT-03).
- Agent `save_item` → Inbox (default) and → auto-approve folder (when enabled) (FR-AGENT-06).
- `get_folder` returns root→parent→child taste chain in order with labels (FR-LIB-05).
- Corrupt video upload → item saved + "analysis failed, retry" → retry succeeds (FR-ANALYSIS-04).
- Port busy → clear error naming how to free it (NFR-REL-01).
- No telemetry: no outbound requests except user-triggered downloads (verify via network log).
