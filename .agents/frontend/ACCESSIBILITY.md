# Frontend — Accessibility

> **Purpose:** keyboard, focus, ARIA, contrast, and testing rules.
> **Requirements:** FR-UI-04. **Target:** Lighthouse accessibility ≥ 90 (Session 2 done criteria),
> WCAG 2.2 AA for text and controls. **Rule:** accessibility is not a polish pass — build it in.

## 1. Keyboard (every feature must work without a mouse)

| Context | Keys |
|---|---|
| Global | `/` focus search · `⌘K`/`Ctrl+K` palette · `Esc` close dialog/sheet/palette · `?` shortcuts help (nice-to-have) |
| Inbox | `A` approve · `D` delete · `J`/`K` next/prev · `Enter` open |
| Grids | Arrow keys move between cards (roving tabindex) · `Enter` open · `Space` select (bulk) |
| Folder tree | Arrow keys expand/collapse/move · `Enter` open · `F2` rename (or menu) |
| Rating | `1`–`5` set rating · arrows adjust |
| Dialogs/sheets | Focus trapped · `Esc` closes · focus returns to trigger on close |

- Shortcuts MUST NOT fire while typing in inputs/textareas (except `Esc`).
- Roving tabindex for grids/trees (one tab stop per composite, arrows move within).
- Skip link ("Skip to content") as the first focusable element.

## 2. Focus management

- **Visible focus:** 2 px accent outline + 2 px offset on every interactive element.
  Never `outline: none` without a replacement. Focus is visible on keyboard nav
  (`:focus-visible`); mouse clicks may suppress it (but never remove it entirely).
- **Dialogs/sheets:** Radix focus trap; initial focus on the dialog title or first control;
  on close, focus returns to the invoking element.
- **Route changes:** focus moves to the screen heading (`tabindex="-1"`) for screen readers.
- **Toasts:** `role="status"` (polite); errors `role="alert"`. Never steal focus for toasts.

## 3. ARIA & semantics

- Use Radix primitives for Dialog, Tabs, Tooltip, Dropdown, Toast (they carry correct ARIA).
  Do not hand-roll ARIA where a primitive exists.
- Landmarks: `nav` (sidebar), `main` (content), `banner` (topbar), `complementary` (taste panel).
  One `h1` per screen; heading order never skips.
- Grids: `role="grid"` only if truly grid-like; otherwise a list of articles with links.
  Cards are `<article>` with a linked title. Images: meaningful `alt` (item title);
  decorative (mascot in empty states) `alt=""`.
- Live regions: Activity feed `aria-live="polite"` (throttled — announce summaries, not every event);
  upload progress `role="progressbar"` with `aria-valuenow`; analysis state as text, not shimmer alone.
- Icon buttons: `aria-label` always (e.g. "Approve item", not just a check icon).

## 4. Contrast & text

- Text AA: `--text`/`--muted` on `--bg`/`--surface` meet 4.5:1 (see DESIGN_SYSTEM.md §1).
  Accent `#E8805F` on black is for large/bold text + UI elements (3:1); body text in accent
  MUST be bold/large or darkened. Light theme: accent text darkened to `#C85A3A`.
- Never convey meaning by color alone: status = color + icon + text label.
- Text spacing: support 200% zoom without horizontal scroll (responsive reflow, §RESPONSIVE_DESIGN).

## 5. Motion & vestibular safety

- Respect `prefers-reduced-motion` + in-app toggle (MOTION_DESIGN.md §4). No parallax,
  no auto-playing video with motion (hover scrub is user-initiated + muted).
- Flashing: no content flashes > 3 times/second (WCAG 2.3.1). Shimmer is slow gradient, not strobe.

## 6. Testing checklist (Session 2 — all must pass before handoff)

- [ ] Full keyboard walkthrough: onboarding → upload → folder → taste edit → inbox approve → settings.
- [ ] Screen reader pass (NVDA/VoiceOver): landmarks, headings, dialogs, toasts announced.
- [ ] Lighthouse accessibility ≥ 90 (record score in handoff).
- [ ] 200% zoom: no clipped text, no horizontal scroll.
- [ ] Reduced motion (both sources): no non-essential motion; all states still readable.
- [ ] Focus visible on every interactive element (tab through the whole app).
- [ ] All icon buttons labelled; all images alt-texted; all forms labelled + errors associated.
