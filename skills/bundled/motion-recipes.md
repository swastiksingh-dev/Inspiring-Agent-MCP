---
name: motion-recipes
description: Tested motion and VFX recipes tied to sound events, with copy-paste springs, cubic-bezier arrays, camera drift amplitudes, type ratios and safe-zone grids. Load before writing transitions so the agent copies a proven move instead of inventing basic VFX.
---

# Motion Recipes — one move per sound event

Pick **one primary** and **one secondary** transition for the whole film. Reuse them. Variety comes from the footage, not from new effects. One surprise around 60–70% through, over in under two seconds. Use spring tokens for interactive/UI motion and cubic-bezier tokens for camera moves and type — never both styles in the same shot.

## Exact tokens (copy-paste)

```js
// Springs — UI, cards, letters, parallax layers.
const springSoft   = { type: 'spring', stiffness: 260, damping: 26, mass: 1 };
const springSnappy = { type: 'spring', stiffness: 400, damping: 30, mass: 1 };

// Cubic-bezier arrays — camera and typography.
const easeOut   = [0.22, 1, 0.36, 1];   // entrances, hover, page moves
const easeInOut = [0.65, 0, 0.35, 1];   // state changes, pushes, holds

// Durations (ms): fast 120 · medium 220 · slow 360 · ambient 8000–12000.
```

Camera drift amplitudes (all `easeInOut`, one axis at a time):

```js
// near-still breath — quiet open
{ scale: [1.00, 1.04], xPercent: 0,    yPercent: 0,    duration: 8,  ease: easeInOut }
// slow push — warmer drop
{ scale: [1.00, 1.06], xPercent: 0.6,  yPercent: 0.4,  duration: 10, ease: easeInOut }
// whip carry — rising pulse only, 6 frames at 24 fps
{ xPercent: [0, -8], blur: [0, 24], duration: 0.25, ease: easeOut }
```

Typography scale — ratio **1.25** (major third), two families + one mono max:

```
caption 12/16 · small 15/20 · body 19/26 · h3 24/32 · h2 30/40 · h1 38/48 · display 48/56
```

Safe-zone grid (16:9 film):

```
12 columns · 24 px gutter desktop / 12 px mobile · 64 px outer margin desktop / 24 px mobile
8 px baseline · keep all type inside a 5% left/right inset
reserve the top 12% for the title band and the bottom 18% for logo/captions
contact sheet: 4 columns, ≤1600 px wide, each tile labelled #NN m:ss.s CUT|BEAT|CHECK
```

## quiet open

Near-still image. One mark or a single word, slow breath (`scale 1.00 → 1.04`, `easeInOut`, 8 s). Paper texture, soft vignette. No flash, no sound hit. Hold long enough that the first sound feels like an arrival.

## beat or hit

Flash-through-warm-white: 4–8 frame opacity pulse of `#FFF4E0`, peaking on the cut frame. Or a mono label revealed with a 6-frame clip-path typewriter (`springSnappy` on the reveal). The visual event lands **one frame before** the beat so the hit feels punchy. Never both on the same beat.

## rising pulse

Shorter shots (0.7–1.4 s). One whip blur on the energy carry: outgoing `xPercent → -8` with `blur 0 → 24` in 6 frames (`easeOut`), incoming mirrors. Kinetic words arrive with `y 14 → 0`, `blur 6 → 0`, `easeOut`, 0.5 s. Stagger only seeded.

## sound change / warmer drop

Lengthen shots to 2–4 s. Slow push-in `scale 1.00 → 1.06` with `xPercent 0.6 / yPercent 0.4` drift over 10 s (`easeInOut`). Small mono labels in `\ kebab-case \`, one per shot. Wider reverb in the sound, more negative space in the frame. No transition effect — let the footage breathe.

## silence

Stop moving. Hold a frame or dip to paper. Remove overlays entirely for two beats. This is the most premium move and it costs nothing.

## one 3D depth move

A single restrained parallax: real footage on two planes with a slow camera push (`scale 1.00 → 1.06`, `easeInOut`, 10 s), or one simple object seen from a shifting angle (`xPercent ±0.6`, `yPercent ±0.4`). Never a spinning logo, never a wireframe globe. Keep it under two seconds and tie it to the film's one surprise.

## match cut

Align shape, colour or motion across the cut: eye → light, circle → flower centre, macro → wide. Plan the two frames before building. No dissolve.

## light leak (secondary only)

Warm radial gradient, `mix-blend-mode: screen`, moving 20–30% of frame width over 10–14 frames between proof shots (`easeOut`). Never over a face. This is the one place a gradient is allowed, and it is a light effect, not a background.

## finishing stack (every shot)

1. Normalise each clip's exposure with CSS `filter`.
2. One shared grade: `contrast(1.08) saturate(0.92) sepia(0.08)` for warm documentary.
3. Halation on bright highlights only, `blur(18px) brightness(1.4)`, screen blend at 0.18.
4. Seeded grain driven from the paused timeline — never `Math.random()` at render time.
5. Vignette `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.28) 100%)`.
6. Text sits **above** the grain track so it stays readable.

## Anti-patterns

Gradient mesh backgrounds, glassmorphism, neon glow, bouncing or spinning logos, a different transition every cut, whoosh on every cut, more than eight motion behaviours in one film. Hard rules: no AI-generated video clips; only supplied or properly licensed media with credit; end quieter than you begin; measure a draft and verify it before render. A visual scorecard that passes does not excuse any of these.
