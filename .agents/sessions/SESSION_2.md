# Session 2 — The Dashboard (UI and Motion)

> **Goal:** the full dashboard, wired to the Session 1 API, looking and feeling premium.
> **Read first:** `docs/SESSION_1_HANDOFF.md` (mandatory) + `frontend/*` +
> `backend/REST_API_SPEC.md` (the contract you consume) + `backend/SERVER_ARCHITECTURE.md` §6 (SSE).
> **Starter prompt:** `SESSION_STARTER_PROMPTS.md` (Session 2).

## 1. Scope (exact)

**In scope:** Vite + React + Tailwind app in `web/`, design system, app shell, all 8 screens,
upload UX, taste editor, inbox, moodboards, activity, settings/backup UI, onboarding, motion
system, responsive + accessibility, Playwright tests, placeholder brand assets.

**Out of scope (do NOT build):** link download / yt-dlp (Session 3), npm packaging, README,
real brand assets (placeholders via `assets.ts` only), any REST/MCP contract changes
(without updating specs + re-running Session 1 tests), light-theme perfection (tokens only).

## 2. Ordered tasks

1. **Setup:** Vite + React 19 + Tailwind v4 (CSS-first `@theme`) in `web/`; build output
   served by Fastify at `/`; dev proxy `/api` → `127.0.0.1:4747`. Fonts bundled locally.
2. **Design system:** tokens, type scale, spacing (`DESIGN_SYSTEM.md`); base components
   (Button, Card, Dialog, Sheet, Tabs, Tooltip, Toast, Command palette) on Radix + tokens.
3. **App shell:** sidebar tree (create/rename/move/drag-reorder), topbar, search (`/`),
   Inbox badge, bottom nav (mobile) / icon rail (tablet). (`UI_UX_SPECIFICATION.md` §1.)
4. **Library + folder views:** masonry + 16:9 grids, filters, sort, virtualised lists,
   breadcrumbs, subfolder tiles, taste panel (autosave + preview + inheritance toggle).
5. **Upload:** global drag-and-drop, multi-file, per-file progress, analysing shimmer,
   live updates via SSE (invalidate Query keys — never mirror server state).
6. **Item detail:** video player + key-frame strip + scene timeline, metadata editing,
   rating, tags, colors, usage history, "Copy agent prompt". Shared-element transition.
7. **Inbox** (keyboard A/D/J/K, bulk actions) · **Moodboards** (drag-in canvas) ·
   **Activity** (live feed) · **Settings + Backup UI** · **Onboarding** (3 steps + connect snippets).
8. **Motion:** full catalogue M-01…M-20 (`MOTION_DESIGN.md`), reduced-motion (both sources),
   60 fps check. ASCII hero + mascot via `motion/` components.
9. **Responsive + a11y:** breakpoints per `RESPONSIVE_DESIGN.md`; keyboard/focus/ARIA per
   `ACCESSIBILITY.md`; Lighthouse a11y ≥ 90.
10. **Tests:** Playwright (onboarding, create folder, upload, edit taste.md, approve inbox)
    + screenshots of all 8 screens for the handoff.

## 3. Expected files/modules

`web/*` per `DIRECTORY_STRUCTURE.md` §1 (`web/src/{api,components,screens,motion}/*`,
`assets.ts`, `tailwind.css`), `assets/` placeholders, `test/e2e/*`,
`docs/SESSION_2_HANDOFF.md`. No backend changes except bug fixes (record each in handoff).

## 4. Testing instructions

- `npm run lint && npm run typecheck && npm test` (backend still green) + `npm run test:e2e`.
- Browser checks: full flow without terminal; keyboard-only walkthrough; reduced-motion on/off;
  390/768/1440/1920 widths; Lighthouse a11y + perf scores recorded.
- Screenshots: all 8 screens (desktop + mobile for shell/detail) → attach to handoff.

## 5. Dependencies on previous work

Session 1 REST + SSE contracts (frozen — see §1). Previous handoff MUST be read first;
any Session 1 known issue touching the UI is fixed or explicitly deferred in the handoff.

## 6. Completion criteria (all must hold)

- [ ] Whole flow in browser without terminal; no console errors.
- [ ] All 8 screens match UI_UX_SPECIFICATION.md; screenshots in handoff.
- [ ] Motion smooth + disable-able; Lighthouse a11y ≥ 90; Playwright green.
- [ ] `docs/SESSION_2_HANDOFF.md` written (completed/remaining/known-issues/tests/next-steps).

## 7. Handoff requirements

Use `HANDOFF_TEMPLATE.md`. MUST include: screenshots, Lighthouse scores, Playwright results,
asset placeholder list (for Session 3), any contract drift, and precise Session 3 next steps.
