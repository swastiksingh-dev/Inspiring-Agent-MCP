# Frontend — Motion Design

> **Purpose:** every animation with its reason, duration, easing, and reduced-motion behaviour.
> **Library:** Framer Motion (`framer-motion@14`). **Rule:** if it moves, it is in this file.
> No ad-hoc `transition` values in components — import shared variants from `web/src/motion/`.
> **Requirements:** FR-UI-03. **Perf budget:** 60 fps on a mid-range laptop; no layout thrash;
> lazy thumbnails; virtualised lists for 5,000+ items (see PERFORMANCE.md).

## 1. Principles

1. **Motion explains, it does not decorate.** Every animation answers: where did this come
   from, where is it going, what just changed?
2. **Calm by default.** Short, soft, springy — never bouncy, flashy, or looping (except
   the mascot idle + ASCII drift, which are ambient and slow).
3. **Interruptible.** All motion can be interrupted mid-flight (drag, rapid nav) without
   glitches. Use springs/variants, not keyframed timelines, for interactive elements.
4. **Reduced motion is a first-class mode.** `prefers-reduced-motion` OR the in-app toggle
   disables everything except opacity fades ≤ 150 ms (see §4).

## 2. Easing & duration tokens

| Token | Value | Use |
|---|---|---|
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entrances, hovers, page transitions |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | State changes, expand/collapse |
| `spring-soft` | `{ type: 'spring', stiffness: 260, damping: 26 }` | Folder tree, sheets, palette |
| `spring-snappy` | `{ type: 'spring', stiffness: 400, damping: 30 }` | Buttons, chips, toggles |
| `dur-fast` | 120 ms | Hovers, focus, tooltips |
| `dur-med` | 220 ms | Cards, dialogs, sheets |
| `dur-slow` | 360 ms | Page transitions, shared-element |
| `dur-ambient` | 8–12 s loop | ASCII drift, mascot idle (paused off-screen) |

## 3. Animation catalogue (implement all; each has a reason)

| # | Animation | Trigger | Spec | Reason |
|---|---|---|---|---|
| M-01 | **ASCII/dither hero drift** | Home header + empty states visible | Canvas/SVG dot field, 30 fps cap, pauses when tab hidden/off-screen; dots within 120 px of cursor brighten slightly | Ambient identity; signals "alive" without noise |
| M-02 | **Mascot idle** (blink + headphone bob) | Mascot visible | Blink every 3–5 s (120 ms), bob 4 px loop 3 s | Friendly presence; draws eye to empty/loading states |
| M-03 | **Mascot happy hop** | Agent saves an item (SSE `inbox.received`) | 2 hops, 240 ms each, spring-soft | Reward + confirms the save landed |
| M-04 | **Card stagger entrance** | Grid first render / filter change | Fade-up 8 px, 220 ms, 30 ms stagger, max 12 items animated | Orientation: "these just loaded" |
| M-05 | **Card hover lift + glow** | Hover (pointer:fine) | TranslateY −2 px, coral glow (§DESIGN_SYSTEM), 120 ms | Affordance: "this is interactive" |
| M-06 | **Video hover scrub** | Hover on video card | Cycle key frames at 4 fps, muted, no audio | Preview without playing; cheap (pre-extracted frames) |
| M-07 | **Upload fall-in** | Upload completes (SSE/201) | Card drops from 12 px above + fades, 220 ms spring-soft | Confirms arrival in the grid |
| M-08 | **Analysis shimmer** | `analysis_status` pending/running | Gradient sweep 1.6 s loop on thumbnail + "Analysing…" label | Honest progress; never a frozen card |
| M-09 | **Key-frame pop-in** | `analysis.completed` | Frames scale 0.9→1 + fade, 40 ms stagger | Delight + signals analysis finished |
| M-10 | **Shared-element card → detail** | Card click → detail | Thumbnail morphs to detail hero, 360 ms ease-out (Framer Motion `layoutId`) | Continuity: "same object, closer look" |
| M-11 | **Folder tree spring expand** | Chevron / drag-drop | Height spring-soft, chevron rotates 90° 160 ms | Spatial model: children live under parents |
| M-12 | **Drop-target glow** | Drag over folder/sidebar | Accent border pulse + slight scale 1.01, 120 ms | Drop affordance; prevents mis-drops |
| M-13 | **Activity slide-in + pulse** | New SSE event | Entry slides from top 160 ms; sidebar dot pulses once (accent) | Awareness without interruption |
| M-14 | **Command palette open/close** | `⌘K` / `Esc` | Scale 0.98→1 + fade, 160 ms spring-snappy; results stagger 20 ms | Focus: "you are in command mode" |
| M-15 | **Dialog/sheet enter/exit** | Open/close | Fade + translateY 8 px, 220 ms ease-out; overlay fade 160 ms | Modality clarity |
| M-16 | **Toast slide-in** | Action completes | Slide from bottom-right 220 ms spring-soft, auto-dismiss 4 s | Confirmation + Undo opportunity |
| M-17 | **Page/route transition** | Nav between screens | Cross-fade 180 ms (no slide — calm) | Orientation without disorientation |
| M-18 | **Rating star pop** | Star click | Scale 1.3→1 spring-snappy 160 ms | Tactile feedback |
| M-19 | **Inbox approve sweep** | Approve action | Card slides right + fades 220 ms, next card moves up | Queue progress: "one down" |
| M-20 | **Onboarding step transition** | Next/back | Slide-x 24 px + fade 220 ms ease-out | Progress through a guided flow |

## 4. Reduced motion (mandatory)

- **Sources:** `prefers-reduced-motion: reduce` media query **OR** Settings toggle
  (`settings.reducedMotion`). Either one enables reduced mode.
- **Behaviour:** M-01 (static texture), M-02 (static mascot), M-06 (no scrub — show poster),
  M-08 (static "Analysing…" label, no sweep), M-10 (instant, no morph), M-11 (instant toggle).
  Everything else becomes opacity-only ≤ 150 ms. No springs, no stagger, no loops.
- **Implementation:** `useReducedMotion()` hook (Framer Motion) + `data-motion="reduced"`
  on `<html>`; CSS kills transitions under `[data-motion="reduced"] *`. Test both sources.
- **Never** use motion to convey information that disappears in reduced mode (e.g. analysis
  state must be text + icon, not shimmer alone).

## 5. Performance rules

- Animate **transform + opacity only**. Never animate width/height/top/left (layout thrash).
- Canvas (M-01) capped at 30 fps, `devicePixelRatio` ≤ 2, paused on `visibilitychange`
  and when off-screen (IntersectionObserver). Dot count ≤ 800.
- Thumbnails lazy-load (`loading="lazy"`, IntersectionObserver for grids). Virtualise > 500 items.
- No animation may block input: interactive elements respond within 100 ms even mid-animation.
- Session 2 verifies with Lighthouse + manual 60 fps check on a mid-range laptop; record
  results in the handoff. Session 3 re-checks under the 5,000-item stress test.
