# Session 3 — Link Download, Polish, Packaging, README, Release

> **Goal:** a release-ready, publish-ready project. **Read first:** both handoffs
> (`docs/SESSION_1_HANDOFF.md`, `docs/SESSION_2_HANDOFF.md`) + `backend/MEDIA_INGESTION.md`
> (§3 yt-dlp) + `github/*` + `engineering/PERFORMANCE.md`, `DEPENDENCY_POLICY.md`.
> **Starter prompt:** `SESSION_STARTER_PROMPTS.md` (Session 3).
> **Hard rule:** do NOT run `npm publish`. Prepare everything; give the owner exact commands.

## 1. Scope (exact)

**In scope:** yt-dlp link-download module, backup/restore hardening, rescan/trash/settings
polish, real brand assets, npm packaging, cross-platform CI, performance + security review,
README + docs + CONTRIBUTING/SECURITY/templates, clean-install test, release checklist.

**Out of scope:** `npm publish` / GitHub release creation (owner does it), any v2 features
(AI descriptions, semantic search, palettes/fonts, audio, extension, tray app), architecture
refactors of Sessions 1–2.

## 2. Ordered tasks

1. **Link download:** `src/ingest/link-download.ts` (isolated, swappable) — first-use yt-dlp
   download into `tools/`, progress via SSE, per-type errors + manual-upload fallback,
   Update-downloader button, settings status. (`MEDIA_INGESTION.md` §3.) Mocked tests +
   real-URL smoke where network allows (record what was actually tested).
2. **Hardening:** backup/restore edge cases (zip-slip, large libraries), rescan, trash
   restore, auto-approve option end-to-end, settings polish. Re-run security suite.
3. **Real assets:** drop in generated assets per `github/BRAND_ASSETS.md` (banner, social
   preview, mascot + sprite, logo, hero, empty states). Update **only** `web/src/assets.ts`
   (+ favicon/manifest). Verify no placeholder remains.
4. **Packaging:** `npm pack` check, `files` whitelist, `bin` (`inspiring-agent`), build step
   bundles `web/dist`, `postinstall` does nothing heavy, version `1.0.0`, `engines`,
   `repository`, `keywords`. (`github/CONTRIBUTING_AND_RELEASE.md`.)
5. **Cross-platform + CI:** paths, ffmpeg binaries, Windows locking; CI matrix
   Linux/macOS/Windows green. (`TESTING_STRATEGY.md` §5.)
6. **Performance + security pass:** 5,000-item stress test vs budgets (`PERFORMANCE.md` §3);
   full security checklist review (`SECURITY.md`); fix or record every finding.
7. **README + docs:** README per `github/README_SPECIFICATION.md` (real screenshots + demo
   GIF, no fake badges), `docs/agent-guide.md`, `writing-taste.md`, `troubleshooting.md`,
   `CONTRIBUTING.md`, `SECURITY.md`, issue templates, `CHANGELOG.md`.
8. **Clean-install test:** fresh folder → install packed tarball → onboard → connect OpenCode →
   run the 7-step launch-video story (`ACCEPTANCE_CRITERIA.md` §1). Record evidence.
9. **Release checklist:** `docs/RELEASE_CHECKLIST.md` with exact owner commands
   (`npm login`, `npm publish --access public`, GitHub release, tag, social preview).
   Do not execute publish/release.

## 3. Expected files/modules

`src/ingest/link-download.ts`, real `assets/*`, `package.json` packaging fields,
`README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.github/ISSUE_TEMPLATE/*`,
`docs/{agent-guide,writing-taste,troubleshooting,RELEASE_CHECKLIST}.md`,
`docs/SESSION_3_HANDOFF.md`.

## 4. Testing instructions

- Full suite: `npm run lint && npm run typecheck && npm test && npm run test:e2e` + CI matrix.
- Clean-install tarball test (task 8) — the most important test in this session.
- Stress test numbers vs budgets; security suite re-run. All results in the handoff.

## 5. Dependencies on previous work

Sessions 1–2 complete (both handoffs read). Session 3 needs Session 1's queue/analysis +
Session 2's settings/backup UI hooks for link download. No contract changes without spec updates.

## 6. Completion criteria (all must hold)

- [ ] Tarball installs + runs clean; all CI green; README complete; checklist ready.
- [ ] 7-step story passes on the clean install (evidence in handoff).
- [ ] No placeholders, no fake claims, no unrecorded known issues.
- [ ] `docs/SESSION_3_HANDOFF.md` written. Owner has exact publish commands (not yet run).

## 7. Handoff requirements

Use `HANDOFF_TEMPLATE.md`. MUST include: clean-install log, stress numbers, CI URLs,
README screenshot list, anything not verified (plainly), and the exact owner publish steps.
