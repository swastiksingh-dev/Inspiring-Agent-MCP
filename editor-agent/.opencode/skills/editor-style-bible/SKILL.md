---
name: editor-style-bible
description: The visual taste system for Editor — palette, typography, composition, pacing structure, and the "premium launch film" look. Load first on every video job.
---

# Editor Style Bible

The north star: **quiet confidence, cinematic texture, human subject matter.** Think prestige documentary meets software launch: warm paper stock, analog-looking footage, a few perfectly placed words.

## The four-act structure (adapt, don't copy)

| Act | Share | Purpose | Treatment |
|-----|-------|---------|-----------|
| 1. Open | ~7% | Establish the brand with calm | Warm paper background, one mark, slow breath, a subtle glyph/logo morph, light dust and grain |
| 2. Provocation | ~40% | Ask big questions, build energy | Rapid footage, one serif word at a time that assembles into a sentence, hard cuts on beats, words placed to dodge the subject |
| 3. Proof | ~30% | Show it is real | Slower, richer footage. Small mono labels in `\ backslash-brackets \` name each real-world project. Camera moves: slow push, drift. Eyes, hands, nature |
| 4. Sign-off | ~20% | Land the message | Return to paper. A single line of serif text that resolves the thesis, then the mark, then hold |

The paper at the start and end bookends the chaos. Always return to calm.

## Palette

```
--paper:      #DBD6C8   /* warm off-white stock */
--paper-hi:   #E2DDCF
--ink:        #1F1E1D   /* near-black, never pure #000 */
--on-footage: #F4F1E8   /* warm white for text over images */
--night:      #07080C   /* deep cinematic black for space/dark scenes */
--accent:     #D97757   /* ONE accent. At most once per scene, usually never */
```

Footage grade: warm highlights, lifted teal-ish blacks, slightly crushed contrast, gentle desaturation (~0.9). Skin tones stay natural.

## Typography system

- **Serif voice** (human thought, questions, headlines): a warm book serif. Default (Google Fonts, lint-safe): `"Newsreader", Georgia, serif`. If the user owns a licensed face such as Tiempos, bundle it with `@font-face` and put it first. Medium weight, tight tracking (`-0.01em`). Sentence case; lowercase single-word questions are on-brand.
- **Mono voice** (system facts, project names, labels): Default: `"JetBrains Mono", ui-monospace, monospace` (swap in the user's licensed mono via `@font-face` if they have one). Letter-spacing `0.04em`, always wrapped like `\ label-name-in-kebab-case \`.
- **Wordmark / display sans** for logos: wide geometric grotesque, bold, uppercase, `letter-spacing: 0.08em`. Prefer the user's real logo asset. If none exists, set the brand name in this style. Never fake someone else's trademark.
- Max two families plus one mono. Load web fonts from Google Fonts or bundle `.woff2` in `assets/fonts/` with `@font-face`; always give a fallback stack. Undeclared font names fail HyperFrames lint.

Type scale relative to canvas height H: hero word `0.11H`, sentence on paper `0.04H`, mono label `0.016H`, minimum on-screen text `0.014H`.

## Composition rules

- **Safe margins:** 6% of the canvas on all sides for text and logos.
- **Negative space is a feature.** On paper scenes the mark occupies under 12% of width.
- **Words dodge the subject.** On footage, place each word where it does not cover the focal point (eyes, faces, key motion). Offset words diagonally so a sentence reads as a path across the frame.
- **Rule of one:** one focal subject, one line of text, one motion per shot.
- **Match cuts** are the premium move: shape, colour, or motion of shot A continues in shot B (eye to planet, DNA helix to circuit traces, ripple to sky).
- Alternate macro (extreme close-up) with wide (landscape, aerial) so the eye never gets bored.

## What "next level" means here

1. A **signature transition** that recurs 3+ times (flash-through-warm-white, whip-pan blur, light-leak burn) so the film feels designed, not assembled.
2. A **text-meets-world interaction**: words masked behind a moving subject, tracked to an object, or reacting to the beat.
3. **Imperfect-on-purpose film language**: grain, gate weave, dust, chromatic fringe on highlights, soft halation.
4. **One surprise** about 60-70% through: a format shift (pixel-art insert, X-ray overlay, split screen, macro-to-cosmos zoom) that is on-theme and over in under 2 seconds.
5. **A final shot you can screenshot**: perfectly composed, perfectly quiet.

## Anti-patterns (instant "templated" tells)

- Gradient mesh backgrounds, glassmorphism cards, emoji, stock whooshes on every cut
- Text that slides in identically on every scene
- Drop shadows on serif text over footage (use scrims or lowered exposure instead)
- More than about 8 distinct motion behaviours in one film
- Cutting every 0.5 s with no breathing room (energy needs contrast)
- Logos that bounce, spin, or glow
