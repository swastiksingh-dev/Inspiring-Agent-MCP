---
name: editor-texture-and-grade
description: Film texture and color grading recipes (grain, halation, vignette, gate weave, light leaks, CSS/SVG filters) that make HTML-rendered video feel analog and cinematic. Load when grading footage or finishing a film.
---

# Texture and Grade

Digital-clean HTML video looks cheap. The fix is a consistent **finishing stack** applied to everything, so footage from different sources feels like one film.

## Finishing stack (apply in this order, bottom to top)

1. **Footage normalisation:** per-clip CSS `filter` to match exposure and white balance.
2. **Film grade:** shared grade on a wrapper or per clip.
3. **Halation / bloom:** soft glow on highlights.
4. **Grain:** full-frame overlay, seeded, animated per frame.
5. **Vignette:** subtle, 12-20% darkening at the corners.
6. **Dust and gate weave:** tiny speckles and 0.3-0.8 px jitter, very subtle.

## Grade recipes (CSS filter strings)

```css
/* Warm documentary (default) */
filter: contrast(1.08) saturate(0.92) sepia(0.08) brightness(0.98);

/* Cool night / space */
filter: contrast(1.12) saturate(0.85) hue-rotate(-6deg) brightness(0.92);

/* Sun-faded 16mm */
filter: contrast(0.96) saturate(0.88) sepia(0.14) brightness(1.04);
```

Lifted blacks: overlay a `rgba(18, 24, 30, 0.10)` layer with `mix-blend-mode: lighten` or `screen` at low opacity.
Warm highlights: overlay `rgba(255, 196, 140, 0.06)` with `mix-blend-mode: soft-light`.

Skin tones must stay natural. If a face looks orange or grey, back off the sepia and saturation tweaks on that clip.

## Grain (deterministic)

Do **not** use `Math.random()` at render time. Pre-generate N noise frames from a seeded PRNG into canvases or an SVG `feTurbulence` with a per-frame `seed`, and switch frames from the timeline.

```html
<svg width="0" height="0" style="position:absolute">
  <filter id="grain-f">
    <feTurbulence id="grain-turb" type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="1" stitchTiles="stitch"/>
    <feColorMatrix type="saturate" values="0"/>
  </filter>
</svg>
<div id="grain" class="clip" data-start="0" data-duration="72" data-track-index="8"
     style="position:absolute;inset:0;mix-blend-mode:overlay;opacity:.22;filter:url(#grain-f);pointer-events:none"></div>
```

Animate the seed from the timeline at 12-24 steps per second:
```js
const turb = document.getElementById('grain-turb');
const state = { s: 0 };
tl.to(state, { s: TOTAL * 18, duration: TOTAL, ease: 'none',
  onUpdate: () => turb.setAttribute('seed', Math.floor(state.s) % 997) }, 0);
```
(`templates/launch-film` ships this as `grainField()`.) Strength guide: paper scenes `0.10-0.16`, footage `0.18-0.26`, dark scenes `0.28`.

## Paper stock

For paper scenes, never use a flat colour. Stack: base `--paper`, a very low-frequency noise layer at 6% for mottling, soft vignette to `#CFC9B8` at the corners, plus the grain. A single faint diagonal "scan streak" every few seconds adds life.

## Halation and bloom

Duplicate the clip layer, apply `filter: blur(18px) brightness(1.4) saturate(1.2)` with `mix-blend-mode: screen; opacity: .18`, and tint toward warm red-orange. Use only on bright, high-contrast shots (light sources, water, sky). Skip on already-soft footage.

## Chromatic fringe

For a lens-like feel on hard highlights: duplicate the layer twice, tint one red (`mix-blend-mode: screen`, offset `+1px`) and one cyan (`-1px`). Keep amplitude 1-2 px at 1080p. Increase to 3-4 px for 3-5 frames on flash transitions.

## Light leaks

Radial gradients (`rgba(255,120,40,.55)` to transparent) with `mix-blend-mode: screen`, moving 20-30% of frame width over 10-14 frames and fading in and out. Place between shots, not over faces.

## Vignette

`radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.28) 100%)` over the full frame. Lighter (`.14`) on paper.

## Quality checks

- Pause on a flat region of footage: grain should be visible but not distracting.
- Check text over grain: legibility first. Lower grain on the text layer's area if needed (text sits **above** the grain track, or use a `mask`).
- Render a 3-second test at final quality; heavy filters can slow renders, so budget time and reduce blur radii if needed.
