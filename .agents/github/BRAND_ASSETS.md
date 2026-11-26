# GitHub — Brand Assets

> **Purpose:** the 8 assets, exact generation prompts, sizes, and placement.
> **Source:** PRD §11 (verbatim prompts — do not paraphrase them when generating).
> **Rule:** generate images **without text** (AI tools misspell text); add title text yourself
> in Figma/Canva using Geist Mono. Original mascot only — never copy an existing brand.
> **Generated:** during Session 2 (owner's job between sessions). **Dropped in:** Session 3.

## 1. Global style line (append to every prompt)

> dark near-black background (#0B0B0C), dotted halftone and ASCII-character dither texture,
> monochrome grey dots with a single warm coral-orange accent (#E8805F), subtle blue accent
> (#3E6FB0), retro terminal meets pixel art, minimal, high contrast, clean, premium, no text,
> no watermark

## 2. Asset list

| # | File | Size | Use |
|---|---|---|---|
| 1 | `assets/banner.png` | 1600×600 | README top banner |
| 2 | `assets/social-preview.png` | 1280×640 | GitHub repo social preview |
| 3 | `assets/mascot.png` (+ `mascot.svg` if possible) | 1024×1024, transparent | Mascot |
| 4 | `assets/logo-mark.svg` / `logo.png` | 512×512 | npm, favicon, app |
| 5 | `assets/hero-ascii.png` | 2400×1200 | Dashboard hero background |
| 6 | `assets/empty-library.png` | 1200×800 | Empty library state |
| 7 | `assets/empty-inbox.png` | 1200×800 | Empty inbox state |
| 8 | `assets/og-dashboard.png` | 1920×1080 | Dashboard screenshot frame (from real UI) |
| + | `assets/mascot-sprite.png` | 5 frames in a row | idle / blink / happy hop / sleeping / surprised |

## 3. Exact generation prompts (PRD §11 — use verbatim + global style line)

**Prompt 1 — README banner (no text):**
> Wide cinematic banner, 1600x600. A dark cozy room rendered entirely in dotted halftone and
> ASCII characters (shelves of tiny framed pictures and film reels, a disco ball, a window, a
> sofa silhouette) fading into darkness at the edges. In the centre-bottom sits a small cute
> original pixel-art creature with a rounded body, little legs, closed happy eyes and large
> headphones, in warm coral-orange with blue headphones. Thin glowing coral line particles flow
> from the shelves of references toward the creature, symbolising inspiration being collected.
> Large empty dark area on the left third for a title. [Global style line]

**Prompt 2 — Social preview (no text):**
> Same scene as the banner, recomposed for 1280x640 with the creature on the right, a stream
> of small floating thumbnail frames (video frames, photos) made of dotted halftone drifting
> toward it, empty dark space on the left for text. [Global style line]

**Prompt 3 — Mascot (transparent background):**
> Original pixel-art mascot character, front view, 64x64 pixel grid upscaled crisply, a small
> rounded coral-orange creature with four stubby legs, tiny arms, closed content eyes, wearing
> blue over-ear headphones, soft pixel shading, centered, plain transparent background, no text.
> Also generate a sprite sheet variant: idle, blink, happy hop, sleeping, surprised
> (5 frames in one row, same size).

**Prompt 4 — Logo mark:**
> Minimal logo mark, a pixel-art square frame made of dots containing a small coral spark or
> four-point star, symbolising inspiration, flat vector look, works at 16px and 512px, coral
> on near-black, no text.

**Prompt 5 — Dashboard hero background:**
> Abstract wide ASCII-art landscape made of characters like dots, hexagons, triangles, slashes
> and hash marks in grey, forming a loose cluster of film frames and photographs floating in
> space, denser on the left fading to empty on the right, near-black background, very low
> contrast so UI can sit on top, seamless horizontal edges. [Global style line]

**Prompt 6 — Empty library:**
> The pixel mascot sitting beside an empty open box with a few dotted halftone picture frames
> floating above it, gentle sparkles, lots of negative space. [Global style line]

**Prompt 7 — Empty inbox:**
> The pixel mascot wearing its headphones, napping beside a tiny mailbox, small "zzz" shapes
> made of dots, calm mood, negative space. [Global style line]

**Prompt 8 (optional) — Animated demo:**
> Record a 10 to 15 second screen capture of the real dashboard: drag a video in, frames appear,
> type a prompt in OpenCode, the activity feed lights up. Convert to GIF/MP4 for the README.

**Banner text (add yourself):** title `INSPIRING AGENT MCP` in Geist Mono bold,
tagline: *"Give your AI agent taste."*

## 4. Placement & placeholders

- Session 2 ships **placeholder** SVGs/PNGs (simple coral-dot compositions) at the same paths,
  loaded via `web/src/assets.ts`. Session 3 replaces files + updates `assets.ts` only.
- Favicon: derive from `logo-mark.svg` (16/32/180 px). `og-dashboard.png` is captured from
  the real UI in Session 3 (never AI-generated fake UI).
- Checklist (Session 3): all 8 (+ sprite) present, correct sizes, palette matches
  DESIGN_SYSTEM.md, no text baked into images (except banner title added manually).
