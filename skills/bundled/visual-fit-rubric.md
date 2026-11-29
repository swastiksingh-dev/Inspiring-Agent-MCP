---
name: visual-fit-rubric
description: The four-axis visual fit rubric behind check_my_edit — pacing/cut density, luminance & palette, motion energy continuity and dead holds over 2.2 s — with exact thresholds and the frozen scorecard shape. Read before judging a draft.
---

# Visual Fit Rubric — how a draft is judged

`check_my_edit` returns one **frozen** scorecard. Do not add or rename fields:

```json
{ "score": 0, "passed": false, "blockers": [], "warnings": [], "passedChecks": [] }
```

- `score` is an integer from 0 to 100.
- `passed` is **exactly** `blockers.length === 0`. A warning never blocks a render.
- `blockers` are hard stops. Fix every one of them, re-measure, then render.
- `warnings` are worth checking but do not stop the render.
- `passedChecks` record what matched. An informational note such as "no large difference found"
  **must** go here (or in `warnings`), never in `blockers`.

Score math: each axis gives its full weight when it passes, half its weight when it warns, and
zero when it blocks. The four weights add up to 100, so the score stays in range.

## The four axes (exact thresholds)

| Axis | Weight | Pass | Warn | Block |
|---|---:|---|---|---|
| **Pacing / Cut Density** | 30 | draft/reference median cut-length ratio in `[0.67, 1.5]` and at least 60% of cuts within 0.12 s of a `cutGrid` beat | ratio in `[0.5, 0.67)` or `(1.5, 2.0]`, or beat hit rate below 60% | ratio `< 0.5` or `> 2.0` (far too fast or far too slow) |
| **Luminance & Palette Match** | 25 | palette distance `≤ 0.18` **and** luminance delta `≤ 0.10` | distance `(0.18, 0.30]` or luminance delta `(0.10, 0.20]` | distance `> 0.30` or luminance delta `> 0.20` |
| **Motion Energy Continuity** | 25 | less than 15% of runtime where draft and `motionCurve` levels are more than one step apart; at least half of `motionPeaks` match within 0.3 s | mismatch `(15%, 35%]` or fewer than half the peaks align | mismatch `> 35%` (movement opposite to the reference) |
| **Dead-Hold Detection** | 20 | no `motionCurve` level `low` run longer than 2.2 s | one `low` run `> 2.2 s` and `≤ 3.5 s`, or a longer hold that lines up with an intentional silence / held line | a `low` run `> 3.5 s` outside an intentional quiet hold |

Field names come from the frozen contract only: `visualDna.medianCutLengthSec`,
`visualDna.palette`, `cutGrid`, `motionCurve`, `motionPeaks`. Do not invent new ones. BPM always
stays an **estimate**.

## How to write the notes

- Passed: "Cut density is close to the reference — no large difference found." → `passedChecks`.
- Warning: "One low-motion hold lasts 2.6 s; shorten it or give it a reason." → `warnings`.
- Blocker: "Pacing is far from the reference (median cut length 2.4x); re-cut to the beat grid."
  → `blockers`.

Never put a "looks fine / close / no large difference" sentence in `blockers`. A mislabelled
informational note is downgraded to a warning by `assembleFitScorecard` in `src/skills/plan.ts`.

If an axis could not be measured, that is a **warning** ("unverified"), never a silent pass.
Say plainly what you could not verify rather than filling the score with guesses.

## Where the rubric lives

`src/skills/plan.ts` exports `VISUAL_FIT_RUBRIC` (weights and thresholds),
`assembleFitScorecard(results)` (builds the frozen shape and enforces the rules above) and
`isInformationalNote(note)`. The measurement is computed elsewhere; this guide and that module
are the definition of what the numbers mean.

## Hard rules still apply

No AI-generated video clips. No purple-blue gradient blobs, neon glow everywhere, spinning 3D
logos or generic centred slides. Only supplied or properly licensed media, credited when the
licence asks. Cuts on the measured beat. A quiet ending. Verify before render. A passing scorecard
does not excuse a breach of these rules.
