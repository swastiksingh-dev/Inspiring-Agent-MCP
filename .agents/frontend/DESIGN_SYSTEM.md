# Frontend — Design System

> **Purpose:** tokens, type, spacing, and component specs. Implement exactly these values.
> **Source:** PRD §10.1. **Stack:** Tailwind CSS v4 (CSS-first `@theme`), Radix primitives,
> Lucide icons, Framer Motion. **Requirements:** FR-UI-02.

## 1. Color tokens (CSS custom properties + Tailwind `@theme`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0B0B0C` | App background |
| `--surface` | `#141414` | Cards, panels, sidebar |
| `--raised` | `#1B1B1C` | Hover/raised surfaces, popovers |
| `--border` | `#262626` | Borders, dividers |
| `--text` | `#EDEDED` | Primary text |
| `--muted` | `#8A8A8A` | Secondary text, placeholders |
| `--accent` | `#E8805F` | Primary actions, active states, focus rings, glows |
| `--accent-2` | `#3E6FB0` | Secondary accent (sparingly: links, info, mascot headphones) |
| `--success` | `#5FBF8F` | Good/approved/success |
| `--danger` | `#E5604D` | Destructive/errors |
| `--warning` | `#E8B45F` | Warnings (derived from accent family; use sparingly) |

- **Dark is the hero theme.** Light theme (optional, PRD §10.1) maps the same tokens to
  light values — implement via `[data-theme="light"]` overrides; do not fork components.
- **Contrast:** `--text` on `--bg` ≈ 15:1, `--muted` on `--bg` ≈ 5.9:1 (AA for normal text).
  Never place `--muted` text on `--raised` at < 4.5:1 — bump to `--text` if in doubt.
- **Texture:** dotted/dither overlay via `radial-gradient(circle, rgba(255,255,255,0.04) 1px, transparent 1px)`
  at 24 px grid on `--bg`. Subtle only — texture must never fight text legibility.

## 2. Tailwind v4 setup (CSS-first — no `tailwind.config.js`)

```css
/* web/tailwind.css */
@import "tailwindcss";
@theme {
  --color-bg: #0B0B0C; --color-surface: #141414; --color-raised: #1B1B1C;
  --color-border: #262626; --color-text: #EDEDED; --color-muted: #8A8A8A;
  --color-accent: #E8805F; --color-accent-2: #3E6FB0;
  --color-success: #5FBF8F; --color-danger: #E5604D;
  --font-mono: "Geist Mono", "JetBrains Mono", ui-monospace, monospace;
  --font-sans: "Inter", system-ui, sans-serif;
  --radius-card: 14px; --radius-control: 10px;
}
```

Use tokens as `bg-bg text-text border-border bg-accent` etc. Never hardcode hex in components.

## 3. Typography

| Style | Font | Size / Line-height | Weight | Use |
|---|---|---|---|---|
| Display | Mono | 32/40 | 700 | Screen titles, hero numbers |
| H1 | Mono | 24/32 | 600 | Folder/item titles |
| H2 | Mono | 18/26 | 600 | Panel headings, labels |
| Body | Sans (Inter) | 15/24 | 400 | Descriptions, notes, `taste.md` preview |
| Small | Sans | 13/20 | 400 | Meta, timestamps, helper text |
| Caption/Label | Mono | 12/16, uppercase, tracking 0.08em | 500 | Chips, badges, table headers |
| Code/Path | Mono | 13/20 | 400 | File paths, snippets, shortcuts (`⌘K`) |

- **Mono for structure, sans for reading.** Headings/labels/numbers in mono give the
  terminal identity; body copy in Inter stays readable at length.
- Load fonts locally (`@fontsource/geist-mono` + `@fontsource/inter` or bundled woff2).
  No runtime Google Fonts calls (offline/local-first). Fallbacks MUST look acceptable.

## 4. Spacing, radii, elevation

- **Spacing scale (4 px base):** 4, 8, 12, 16, 24, 32, 48, 64. Card padding 16–24.
  Grid gaps 16 (dense) / 24 (comfortable). Sidebar 240 px; topbar 56 px.
- **Radii:** cards 14 px, controls (buttons/inputs) 10 px, chips/badges 999 px (pill),
  dialogs 16 px, thumbnails 10 px.
- **Elevation (dark theme):** borders do the work, shadows are soft:
  `0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.4)` for raised cards;
  hover glow `0 0 0 1px rgba(232,128,95,0.35), 0 8px 32px rgba(232,128,95,0.12)`.
- **Focus ring (always visible):** `2px solid var(--accent)` + 2 px offset. Never remove
  outlines without a replacement (see ACCESSIBILITY.md).

## 5. Components (Radix + tokens — never unstyled primitives)

| Component | Spec |
|---|---|
| **Button** | Variants: primary (accent bg, black text), secondary (surface + border), ghost (transparent), danger (danger bg). Sizes: sm (32 px), md (40 px), lg (48 px). Radius 10. Hover: brightness +4%, active: scale 0.98. Loading: spinner + disabled. |
| **Card** | Surface bg, 1 px border, radius 14, padding 16. Hover (interactive): lift 2 px + coral glow. Thumbnail radius 10, 16:9 (video) or masonry (image). |
| **Dialog** | Radix Dialog, overlay `rgba(0,0,0,0.6)` + blur 4 px, panel raised bg, radius 16, max-width 560 px. Title mono 18, body sans 15. |
| **Sheet** | Radix Dialog side variant (right, 480 px desktop / full on mobile). Used for item detail (mobile) + taste editor. |
| **Tabs** | Underline style, accent indicator (2 px), mono labels. |
| **Tooltip** | Raised bg, 12 px mono, 6 px radius, 300 ms delay. |
| **Toast** | Bottom-right stack, raised bg + left accent bar, title + optional action (Undo/View), 4 s auto-dismiss, slide-in. |
| **Input / Textarea** | Surface bg, border, radius 10, 40 px height (input). Focus: accent border + ring. Error: danger border + message. |
| **Chips / Badges** | Pill, 12 px mono uppercase. Tag chips: surface + border. Status: inbox (warning), approved (success), analysing (accent pulse), failed (danger). |
| **Stars (rating)** | Lucide `star`, filled accent for active. Keyboard: arrow keys, `1`–`5` shortcuts. |
| **Folder tree** | Indent 16 px/level, chevron rotate on expand, emoji + name + count. Drag: drop target glows accent. |
| **Command palette** | Centered top (10% viewport), 560 px, raised, input + grouped results, kbd hints. |
| **Empty / Loading / Error** | Mascot + copy + CTA (empty); skeleton shimmer cards (loading); inline message + retry (error). See UI_UX_SPECIFICATION.md. |

## 6. Icons & mascot

- **Icons:** Lucide only (`lucide-react`). 16 px inline, 20 px in buttons, 24 px in nav.
  Never emoji as UI icons (folder emoji is user content, not chrome).
- **Mascot:** original pixel-art creature (coral body, blue headphones) from
  `github/BRAND_ASSETS.md`. Sizes: 24 px (topbar), 64 px (empty states), 128 px (onboarding).
  Sprite frames: idle, blink, happy-hop, sleeping, surprised. Loaded via `web/src/assets.ts`
  (single config — swapping placeholders for real assets is a one-file change).
- **Logo:** pixel-dot square + coral spark (`logo-mark.svg`). Favicon from same source.

## 7. Light theme (optional but specified)

Map tokens: bg `#F7F7F5`, surface `#FFFFFF`, raised `#FFFFFF`, border `#E5E5E0`,
text `#1A1A1A`, muted `#6B6B6B`, accent stays `#E8805F` (darken to `#C85A3A` for text
contrast on white), accent-2/success/danger unchanged. Texture opacity halved.
Toggle in Settings; persists in `settings.theme`. Dark remains default.
