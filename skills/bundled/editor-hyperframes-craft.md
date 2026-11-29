---
name: editor-hyperframes-craft
description: How to author correct HyperFrames compositions (HTML + data attributes + paused GSAP timelines) and run the lint/preview/render loop. Load before writing any composition code.
---

# HyperFrames Craft

HyperFrames turns an HTML composition into a deterministic MP4: headless Chrome plays a seekable timeline and FFmpeg encodes it. Requirements: **Node.js 22+** and **FFmpeg**.

> The official skills (`npx skills add heygen-com/hyperframes`) and docs (hyperframes.heygen.com) are the source of truth. If anything here conflicts with them, **they win**. Verify unfamiliar flags with `npx hyperframes --help` before relying on memory.

## The composition contract

A composition root declares its canvas and identity:

```html
<div id="root" data-composition-id="main"
     data-start="0" data-duration="72"
     data-width="1920" data-height="1080">
  ...clips...
</div>
```

Timing attributes on children:

| Attribute | Meaning |
|-----------|---------|
| `data-start` | Start time in seconds. Can be relative to another clip id: `"intro + 2"`, `"intro - 0.5"` |
| `data-duration` | Seconds on screen. Required for `div`, `img`, sub-compositions. Optional for audio/video |
| `data-track-index` | Layer/track number. **Clips on the same track must not overlap** |
| `data-media-start` | Offset into the source media (in-point) |
| `data-volume` | Audio level for audio or video clips |
| `data-composition-src` | Nest another HTML composition file |

### Non-negotiable rules

1. **Timed visible elements (`div`, `img`, text) need `class="clip"`.** Without it the element is always visible.
2. **`<video>` elements do NOT get `class="clip"`**; the framework manages them. Use `muted playsinline`, and put the soundtrack on a separate `<audio>` for control.
3. **Visual clips must be DIRECT children of the composition root.** Nested clips are not registered.
4. **Register one paused GSAP timeline per composition**, keyed by its `data-composition-id`:
   ```js
   window.__timelines = window.__timelines || {};
   const tl = gsap.timeline({ paused: true });
   // ...tweens...
   tl.set({}, {}, TOTAL_SECONDS); // pad so the timeline never ends before the edit
   window.__timelines["main"] = tl;
   ```
   A key that does not match `data-composition-id` means nothing animates.
5. **Duration comes from `data-duration`**, but a sub-composition whose internal timeline is shorter than its slot can render black afterwards. Pad sub-composition timelines to at least the slot length with a no-op tween.
6. **Determinism:** animate only visual properties (opacity, transform, filter, clip-path, color). No `Date.now()`, no unseeded `Math.random()`, no autoplaying CSS keyframes, no network calls at render time. Seed randomness (the template ships a `mulberry32` helper).
7. **Size your media.** Resize images larger than ~3840 px on the long edge; huge decoded bitmaps exhaust memory.
8. **Only external scripts from allowed CDNs** (jsDelivr, cdnjs). Pin versions, e.g. `https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js`. Prefer vendoring GSAP in `assets/` for offline renders.
9. **Fonts:** load via Google Fonts `<link>` or local `@font-face`. If you measure or split text, wait for `document.fonts.ready` first.

### Rules learned from the real linter (v0.9.x)

10. **Do not animate `letterSpacing`** (or other layout properties such as `width`, `top`, `fontSize`). They snap to whole pixels under seek-by-frame capture and stutter. Animate `x`, `y`, `scale`, `rotation`, `opacity`, `filter`, `clipPath` instead.
11. **Do not call `tl.fromTo()` repeatedly on the same target** without a baseline: GSAP applies from-values at authoring time. For reusable overlays (flash, leak) set the resting state in CSS (`opacity:0`) and use `.to()` only, or add a literal `immediateRender:false` on every call except the first.
12. **Every font family used must be resolvable.** Use Google Fonts families (e.g. Newsreader, JetBrains Mono, Archivo) or declare `@font-face` with a bundled `.woff2`. Do not list proprietary names (Tiempos, Söhne) in a stack unless you ship `@font-face` for them; lint will error.
13. **Keep files readable.** Above ~25 timed elements, split scene groups into `compositions/*.html` and mount them with `data-composition-src`.

## Track plan used by Editor

Each scene is a `div.scene.clip` direct child of the root on one "scene" track, joined by hard cuts or deliberate overlap-transitions. Overlays live on higher tracks.

```
track 0   footage / paper scenes
track 1   scene text and graphics
track 2   signature transition layers (flash, leak)
track 8   film texture overlay (grain, vignette), full duration
track 9   audio: music
track 10  audio: sfx
```

## Production loop

```bash
npx hyperframes init <name>        # or copy templates/launch-film
cd <name>
npx hyperframes lint               # fix every error; read every warning
npx hyperframes preview            # live browser preview
npx hyperframes render -q draft    # fast check render
npx hyperframes render -q delivery # final high-quality render (default preset is "looks", CRF 16)
npx hyperframes doctor             # environment problems
```

Also useful: `npx hyperframes transcribe <file>` for word-level timings (drive kinetic text from these), `npx hyperframes tts` for voiceover, `npx hyperframes add <block>` for catalog blocks such as shader transitions (e.g. `flash-through-white`), charts, and overlays. Browse hyperframes.heygen.com/catalog.

## Common failures and fixes

| Symptom | Cause | Fix |
|---------|-------|-----|
| Element always visible | Missing `class="clip"` | Add it; make it a direct child of root |
| No animation | Timeline key differs from `data-composition-id` | Match exactly |
| Video cuts early | GSAP timeline shorter than the edit | `tl.set({}, {}, total)` |
| Sub-comp black after its animation | Internal timeline shorter than slot | Pad with a no-op tween |
| Text wraps differently on render | Fonts not loaded at build time | Await `document.fonts.ready`; fix widths and `white-space` |
| Flicker in grain or filters | Time-based randomness | Drive from timeline time with a seeded PRNG |
| Out of memory | Giant images | Resize before use |

## Reusable building blocks

`templates/launch-film/index.html` contains tested helpers: `kineticWord`, `monoLabel`, `flashCut`, `grainField`, `vignette`, `lightLeak`, and a seeded PRNG. Reuse and restyle them; do not rewrite from scratch unless needed.
