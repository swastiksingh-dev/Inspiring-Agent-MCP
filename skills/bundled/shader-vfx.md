---
name: shader-vfx
description: Shader-based VFX for HTML video — grain, halation, light leaks, transitions and colour grade, with determinism and restraint as the rules.
---

# Shader and VFX finishing

Texture is what makes HTML-rendered video feel filmed. Use a **consistent finishing stack** on every shot so mixed sources look like one film.

## Finishing stack, bottom to top

1. Normalise each clip's exposure and white balance with CSS `filter`.
2. Apply one shared grade to the whole film.
3. Halation / bloom on bright highlights only.
4. Seed-driven grain over the full frame.
5. Gentle vignette (12–20% corner darkening).
6. Optional dust and 0.3–0.8 px gate weave.

## Deterministic grain

Never use `Math.random()` at render time. Generate seeded noise frames, or animate an SVG `feTurbulence` `seed` from the paused timeline:

```js
const state = { s: 0 };
tl.to(state, { s: TOTAL * 18, duration: TOTAL, ease: 'none',
  onUpdate: () => turb.setAttribute('seed', Math.floor(state.s) % 997) }, 0);
```

Strength: paper `0.10–0.16`, footage `0.18–0.26`, dark scenes `0.28`. Text sits above the grain track or uses a mask — legibility wins.

## Grade recipes (CSS filter)

```css
/* warm documentary */
filter: contrast(1.08) saturate(0.92) sepia(0.08) brightness(0.98);
/* cool night */
filter: contrast(1.12) saturate(0.85) hue-rotate(-6deg) brightness(0.92);
/* sun-faded 16mm */
filter: contrast(0.96) saturate(0.88) sepia(0.14) brightness(1.04);
```

Keep skin tones natural. If a face turns orange, back off the sepia on that clip.

## Transitions worth keeping

Flash-through-warm-white (4–8 frames peaking on the cut), whip blur, light-leak burn between proof shots, dip-to-paper for the bookends, match cut. Pick one primary and one secondary and reuse them. No random wipes.

## Restraint

One accent colour. At most eight distinct motion behaviours in a film. If removing an effect would not hurt the film, remove it. Check a 3-second draft at final quality — heavy blur and filters can make renders painfully slow.
