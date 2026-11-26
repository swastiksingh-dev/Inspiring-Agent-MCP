# Frontend — Responsive Design

> **Purpose:** mobile / tablet / desktop behaviour. **Rule:** do not shrink the desktop
> sidebar onto mobile — each breakpoint gets a meaningful layout.
> **Requirements:** FR-UI-04. **Breakpoints (Tailwind defaults, use as-is):**
> `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536.

## 1. Layout per breakpoint

| Breakpoint | Shell | Grid | Detail | Taste editor |
|---|---|---|---|---|
| **Mobile** (< 768) | Bottom nav (Library, Inbox, Boards, More) + top search icon; sidebar becomes a drawer (hamburger) | 2-col masonry, 12 px gaps, full-bleed cards | Full-screen sheet (swipe-down to close) | Full-screen sheet |
| **Tablet** (768–1023) | Collapsed icon sidebar (64 px) + topbar | 3-col masonry / 16:9 grid | Sheet (right, 480 px) | Sheet (right, 480 px) |
| **Desktop** (≥ 1024) | Full sidebar (240 px, collapsible) | 4–6 col masonry / 16:9 grid | Page (shared-element from card) | Side panel (360 px, collapsible) |
| **Wide** (≥ 1536) | Full sidebar + wider content (max 1600 px) | 6+ col, larger thumbs | Page, two-column (preview + metadata) | Side panel |

- **Navigation:** mobile bottom nav has 4 targets ≥ 44 px (touch). Tablet icon rail shows
  tooltips. Desktop sidebar shows tree + counts. The folder tree is reachable on every
  breakpoint (drawer on mobile, rail popover on tablet) — never mobile-orphaned.
- **Topbar on mobile:** search icon expands to full-width input; Upload becomes a floating
  action button (FAB, bottom-right above nav) + topbar icon. Inbox badge moves to bottom nav.

## 2. Media grids

- **Masonry (images):** CSS columns (2 mobile / 3 tablet / 4–5 desktop). Column count via
  Tailwind classes, not JS. Lazy-load + `aspect-ratio` placeholders to prevent layout shift.
- **16:9 (video):** `grid-cols-2/3/4/6` by breakpoint. Hover scrub (M-06) only on
  `pointer: fine` + `hover: hover` — touch devices show the poster (no hover states).
- **Virtualisation:** > 500 items → windowed list (see PERFORMANCE.md). Masonry + virtualisation
  together: virtualise by rows of columns (document the approach in the handoff).

## 3. Touch & pointer

- All targets ≥ 44 × 44 px on touch (WCAG 2.5.8). Drag-and-drop (folder reorder, moodboard)
  MUST have a non-drag alternative: long-press / "Move to…" menu / keyboard reorder.
  HTML5 drag events do not work on touch — use pointer events or the menu fallback.
- Pinch-zoom on image detail; double-tap to zoom video is optional (native controls suffice).
- Hover-only affordances (card actions, scrub) MUST also be reachable via focus/tap.

## 4. Preview behaviour

- **Mobile detail sheet:** swipe-down to dismiss, drag handle, full-bleed media, sticky
  action bar (Copy prompt / Edit / Trash). Frame strip scrolls horizontally.
- **Tablet sheet:** right-side 480 px, same content, no swipe (close button + `Esc`).
- **Desktop page:** shared-element transition (M-10); frame strip + scene timeline below player;
  metadata in right column on wide screens.

## 5. Performance & content rules

- Images: `srcset` with 320/640/1280 widths from cached thumbnails; never serve originals
  in grids (only in detail "Open original"). Videos: poster + frames in grids, never autoplay
  with sound (muted scrub only).
- Text scales: body 15 px minimum on mobile (no 12 px body copy). Headings scale down one
  step on mobile (Display 32 → 24).
- Test matrix (Session 2): 390×844 (mobile), 768×1024 (tablet), 1440×900 (desktop),
  1920×1080 (wide). Record screenshots in the handoff. No horizontal scroll at any size.
