---
name: editor-motion-and-type
description: Kinetic typography recipes, transitions, camera moves, and easing rules for premium HyperFrames edits. Load when designing text animation, cuts, or movement.
---

# Motion and Type

Motion should feel **weighted and intentional**: fast in, long settle, no bounce. Every animation gets an ease; never use `linear` except for continuous drift.

## Easing vocabulary (use only these)

| Name | GSAP | Use |
|------|------|-----|
| Settle | `power3.out` | Text arrival, most things |
| Snap | `expo.out` | Hard hits on a beat |
| Breath | `sine.inOut` | Slow pushes, drifts, fades |
| Exit | `power2.in` | Things leaving |
| Drift | `none` | Constant slow camera motion only |

Durations: micro `0.12-0.2s`, text in `0.5-0.9s`, text out `0.25-0.4s`, camera drift = shot length.

## Kinetic text recipes

### 1. Sentence-by-word montage (Act 2 signature)
A sentence is delivered **one word per shot**, each word placed in a different region of the frame so the eye traces a path, and each word timed to a cut or a beat.
- Word is set in the serif voice, `--on-footage`, no shadow. Use a soft local scrim (radial gradient at 15-25% black behind the word) if legibility needs help.
- Arrival: opacity 0 to 1 + `y: 14 -> 0` + blur `6px -> 0` over 0.5 s, `power3.out`.
- Hold 0.6-1.4 s, then the shot cuts. The word does NOT need an exit; the cut is the exit.
- Last word of a question gets the question mark and 150-250 ms longer hold.

### 2. Letter scatter-to-assemble
Letters of a word start displaced (`x/y ±40px`, rotation ±8°, opacity 0, seeded random) and resolve into place with `stagger: 0.025`, `power3.out`. Use for emotional or "incurable" style words. Always seeded.

### 3. Subject-aware placement
Before placing text, view a snapshot. Put text in negative space away from eyes/faces. If the subject moves through the frame, animate the text with a slow counter-drift (`x: +20 -> -20`, `sine.inOut`) so it feels attached to the world, not pasted on.

### 4. Mono label tag
`\ project-name \` fades in with a 6-frame typewriter reveal (clip-path `inset(0 100% 0 0)` to `inset(0)` in 4 steps), centered or lower-third, 1.2-2.0 s hold, fades out on the cut. Keep to one label per shot.

### 5. Logo reveal (open)
The mark resolves in: `scale 0.96 -> 1`, `opacity 0 -> 1`, `blur 4px -> 0`, or a left-to-right `clipPath` reveal. For a "spreading" wordmark, split into per-letter spans and animate each letter's `x` outward-to-rest (never animate `letterSpacing`, it snaps to pixels). Under 1.4 s. No glow, no bounce.

### 6. End-card line
A single serif sentence on paper, set at `0.04H`, words reveal with `stagger: 0.09`. Hold 1.5-2.5 s. Cross-fade to the mark. Hold the mark 2+ s of silence-adjacent calm.

## Transition library

| Transition | Build | When |
|------------|-------|------|
| **Hard cut** | Plain clip boundary | Default. 70% of the film |
| **Flash-through-warm-white** | 4-8 frame opacity pulse of `#FFF4E0` over the cut, peaking on the cut frame | Signature transition at act changes and big beats |
| **Whip blur** | Outgoing: `x -> -8%`, `filter: blur(0 -> 24px)` in 6 frames; incoming mirrors | Energy carry between dynamic shots |
| **Match cut** | Align shape/position of subject across the cut | Premium moments; plan the framing in advance |
| **Light-leak burn** | Warm radial gradient overlay sweeping across (`mix-blend-mode: screen`) for 10-14 frames | Between "proof" shots |
| **Dip to paper** | Fade through `--paper` | Into/out of Act 1 and Act 4 |
| **Zoom through** | Scale `1 -> 1.6` with blur on outgoing, `1.4 -> 1` on incoming | Macro-to-cosmos reveals |

Rule: pick **one primary** (flash or whip) and **one secondary**; reuse them. Variety comes from the footage, not the transitions.

## Camera moves on footage (2D)

- **Push-in:** scale `1.00 -> 1.06`, `sine.inOut`, over the shot. Default for contemplative shots.
- **Drift:** `x: ±1.5%` plus a slight rotation `±0.4°`, `none` ease.
- **Handheld feel:** seeded noise on x/y at 0.5-1.5 px amplitude, 2-4 Hz.
- **Speed ramp:** footage `playbackRate` shifts are not seekable; build ramps by cutting the source into segments with different `data-media-start` and applying frame-accurate scale pulses instead.
- Scale footage to 104-108% so gate weave and drifts never reveal edges.

## Cadence guide

| Section | Avg shot length |
|---------|----------------|
| Provocation | 0.7-1.4 s |
| Proof | 2.0-3.5 s |
| Open/Sign-off | 4-8 s |

Contrast between fast and slow is what reads as "cinematic". Never hold one cadence for more than ~15 seconds.
