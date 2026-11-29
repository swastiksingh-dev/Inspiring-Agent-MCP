---
name: motion-recipes
description: Tested motion and VFX recipes tied to sound events — flash on a hit, whip blur on a rise, slow push on a warm drop, match cut, light leak, restrained 3D depth move, grain and halation. Load before writing transitions so the agent copies a proven move instead of inventing basic VFX.
---

# Motion Recipes — one move per sound event

Pick **one primary** and **one secondary** transition for the whole film. Reuse them. Variety comes from the footage, not from new effects. One surprise around 60–70% through, over in under two seconds.

## quiet open

Near-still image. One mark or a single word, slow breath (`scale 1.00 → 1.04`, `sine.inOut`, whole shot). Paper texture, soft vignette. No flash, no sound hit. Hold long enough that the first sound feels like an arrival.

## beat or hit

Flash-through-warm-white: 4–8 frame opacity pulse of `#FFF4E0`, peaking on the cut frame. Or a mono label revealed with a 6-frame clip-path typewriter. The visual event lands **one frame before** the beat so the hit feels punchy. Never both on the same beat.

## rising pulse

Shorter shots (0.7–1.4 s). One whip blur on the energy carry: outgoing `x → -8%` with `blur 0 → 24px` in 6 frames, incoming mirrors. Kinetic words arrive with `y 14 → 0`, `blur 6 → 0`, `power3.out`, 0.5 s. Stagger only seeded.

## sound change / warmer drop

Lengthen shots to 2–4 s. Slow push-in `scale 1.00 → 1.06`, `sine.inOut`. Small mono labels in `\ kebab-case \`, one per shot. Wider reverb in the sound, more negative space in the frame. No transition effect — let the footage breathe.

## silence

Stop moving. Hold a frame or dip to paper. Remove overlays entirely for two beats. This is the most premium move and it costs nothing.

## one 3D depth move

A single restrained parallax: real footage on two planes with a slow camera push, or one simple object seen from a shifting angle. Never a spinning logo, never a wireframe globe. Keep it under two seconds and tie it to the film's one surprise.

## match cut

Align shape, colour or motion across the cut: eye → light, circle → flower centre, macro → wide. Plan the two frames before building. No dissolve.

## light leak (secondary only)

Warm radial gradient, `mix-blend-mode: screen`, moving 20–30% of frame width over 10–14 frames between proof shots. Never over a face.

## finishing stack (every shot)

1. Normalise each clip's exposure with CSS `filter`.
2. One shared grade: `contrast(1.08) saturate(0.92) sepia(0.08)` for warm documentary.
3. Halation on bright highlights only, `blur(18px) brightness(1.4)`, screen blend at 0.18.
4. Seeded grain driven from the paused timeline — never `Math.random()` at render time.
5. Vignette `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.28) 100%)`.
6. Text sits **above** the grain track so it stays readable.

## Anti-patterns

Gradient mesh backgrounds, glassmorphism, neon glow, bouncing or spinning logos, a different transition every cut, whoosh on every cut, more than eight motion behaviours in one film.
