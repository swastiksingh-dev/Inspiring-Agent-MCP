# Frontend — UI/UX Specification

> **Purpose:** every screen, layout, and interaction. **Read with:** `DESIGN_SYSTEM.md`
> (tokens/components), `MOTION_DESIGN.md` (animations), `COMPONENT_ARCHITECTURE.md`,
> `RESPONSIVE_DESIGN.md`, `ACCESSIBILITY.md`, `backend/REST_API_SPEC.md` (data contract).
> **Requirements:** FR-UI-01…05, FR-PRODUCT-05/06.
> **Identity:** retro terminal meets pixel art. Premium, calm, minimal. Original mascot.
> Claude's app is an *interaction-quality* inspiration only — do not copy its brand.

## 1. App shell (all screens)

```text
┌──────────┬──────────────────────────────────────────────┐
│ Sidebar  │ Topbar: search (/) · filters · upload · Inbox│
│ - logo   ├──────────────────────────────────────────────┤
│ - nav    │                                              │
│ - tree   │  Screen content                              │
│ - activity│                                             │
│   pulse  │                                              │
└──────────┴──────────────────────────────────────────────┘
```

- **Sidebar (240 px, collapsible to 64 px icons):** logo + mascot mini, nav (Library,
  Inbox with badge count, Moodboards, Activity, Settings), folder tree (collapsible,
  drag to reorder/move, emoji/colour dots, item counts), activity pulse dot.
- **Topbar:** global search (`/` focuses, `Esc` clears), filter chips (type/tag/rating),
  Upload button (primary, coral), Inbox badge, command palette trigger (`⌘K`/`Ctrl+K`).
- **Background:** near-black with a subtle dotted/dither texture (CSS radial-gradient dots
  at 4–8% opacity). The ASCII hero (MOTION_DESIGN.md) appears on Home header + empty states only.
- **Fonts:** Geist Mono (or JetBrains Mono fallback) for headings/labels/numbers;
  Inter for body. Loaded via `@fontsource` or system stack — no Google Fonts network call
  at runtime (local-first; fonts must work offline). See DESIGN_SYSTEM.md §3.

## 2. Screen 1 — Home / Library

- **Header:** ASCII/dither hero band (slow drift, cursor-reactive) + greeting + library
  stats (folders, items, used-this-week). Empty library → mascot + "Your taste library is
  empty" + CTA to onboarding/upload (empty-library.png).
- **Grid:** masonry for images (CSS columns or masonry lib — no extra dep if columns suffice),
  16:9 cards for video. Cards show thumbnail, title, type icon, rating stars, tag chips,
  analysis shimmer while analysing, hover lift + coral glow (MOTION_DESIGN.md).
- **Video hover:** muted preview scrubbed from key frames (cycle frames at 4 fps on hover).
- **Toolbar:** sort (newest/rating/most-used), view toggle (grid/masonry/list), filter chips.
- **Virtualisation:** lists > 500 items MUST virtualise (windowing) — see PERFORMANCE.md.

## 3. Screen 2 — Folder view

- **Breadcrumbs** (root → … → current) + folder actions (rename, recolour, move, trash).
- **Subfolder tiles** row (emoji, name, item count) above the items grid.
- **`taste.md` panel:** collapsible side editor (right, 360 px) with tabs Edit/Preview,
  autosave + "last saved HH:MM" indicator, inherited-taste toggle (shows root→parent→child
  chain with labels). Empty template shows a gentle nudge: "Tell your agent what you like here."
- **Items grid:** same cards as Home, scoped to this folder (+ "include subfolders" toggle).

## 4. Screen 3 — Item detail (page on desktop, sheet on mobile)

- **Preview:** video player (native `<video>` with poster) + **key-frame strip** underneath
  (click a frame → seek). Scene markers on a timeline bar. Images: large viewer + zoom.
  PDFs: first-page image + page count. Notes: rendered Markdown (safe).
- **Metadata panel:** title, description (with "agent-written" badge if applicable),
  *why I like it*, tags (editable chips), rating (1–5 stars), source link (if any),
  dominant-color swatches (click to copy hex), dimensions/duration/fps, file path (copy button).
- **Usage:** "Used N times, M good" + history list + good/bad toggle per entry.
- **Actions:** "Copy agent prompt" (copies a ready-to-paste prompt referencing this item),
  Edit, Move, Trash, Retry analysis (if failed), Open file location (reveals in Finder — best effort).

## 5. Screen 4 — Inbox (review queue)

- Queue list (newest first) with agent name, proposed folder, thumbnail, description.
- **Actions per item:** Approve (choose folder via picker), Edit, Reject (trash).
- **Bulk:** select multiple → approve-all-to-folder / reject-all.
- **Keyboard:** `A` approve, `D` delete, `J`/`K` next/prev, `Enter` open detail.
  Focus ring always visible; shortcuts disabled while typing in inputs.
- Empty → mascot napping + "Inbox zero. Your agents haven't saved anything yet." (empty-inbox.png).

## 6. Screen 5 — Moodboards

- Board list (cards with cover thumbnails + counts) + "New moodboard" button.
- Board canvas: ordered item tiles (drag to reorder, drag from library to add),
  per-item note field, remove button. "Copy agent prompt" per board.
- Empty board → dashed drop zone: "Drag references here to build a moodboard."

## 7. Screen 6 — Activity (live feed)

- Reverse-chronological feed from SSE: "Agent *opencode* read Launch Videos / SaaS",
  "saved 'Hero shot' to Inbox", "Analysis finished for vercel-launch.mp4".
- Each entry: icon, actor, action, target, relative time. New entries slide in + sidebar
  pulse dot (MOTION_DESIGN.md). Filter by actor/type. Pause/resume live updates.
- Empty → "Nothing yet. Connect an agent and ask it to read your taste profile."

## 8. Screen 7 — Settings & Backup

- **Settings:** library location (read-only path + "Move library…" helper with confirm),
  upload limit (MB input), auto-approve toggle + folder picker (default OFF, with warning),
  theme (Dark default / Light), reduced-motion toggle, analysis concurrency (advanced),
  downloader status + "Update downloader" (Session 3).
- **Backup:** "Create backup now" + backup list (name, size, date, Restore / Download).
  Restore requires confirm dialog. Export folder/moodboard buttons live on their screens.
- **Danger zone:** Rescan library, Empty trash (explicit, confirmed). Port shown read-only: 4747.

## 9. Screen 8 — First-run onboarding (3 steps, skippable, resumable)

1. **Name your first categories:** starter-pack chips (Launch Videos, UI Screens, Motion,
   Photography, Branding) + custom name input. Creates folders + `taste.md` files.
2. **Upload your first reference:** drag-and-drop zone + "or paste a link" (Session 3).
   Nudge: "Add a one-line description — your agent will thank you."
3. **Connect your agent:** copy-paste snippets with tabs for OpenCode, Claude Code, Cursor
   (verify formats against current docs at build time — see RESEARCH_NOTES.md).
   "Done — open the library" button. Mascot guides each step (idle/blink animations).

- Onboarding state persists (`settings.onboarded`). Revisit via Settings → "Replay onboarding".

## 10. Global patterns

- **Command palette (`⌘K`):** fuzzy search folders/items/actions ("Go to…", "Upload…",
  "Approve next inbox item…"). Arrow keys + Enter, `Esc` closes. Smooth open/close motion.
- **Toasts:** bottom-right, auto-dismiss 4 s, action buttons (Undo for trash, View for inbox).
- **Dialogs/sheets:** Radix primitives, focus-trapped, `Esc` closes, overlay blur.
- **Loading:** skeleton cards (shimmer) for grids; spinner only for actions < 1 s.
- **Errors:** inline field errors + toast with the server's actionable message. Never blank screens.
- **Empty states:** every list has one (mascot + one-line copy + one CTA). No bare "No data".
