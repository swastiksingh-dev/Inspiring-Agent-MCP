---
name: edit-workflow
description: The plain-language edit plan and hard quality rules. Load this before starting any video edit; it tells you what to show the user and what you are never allowed to do.
---

# Edit Workflow — read this before any video job

Work in this order. Show the user the short plan in step 2 before you build.

## 1. Listen and look first

- Call `get_taste_profile`, then `get_folder` for the relevant category.
- Call `get_item` on the references you will use, then **`get_item_audio`** on each video. The sound report tells you the tempo, the silent gaps, the loudness and the moments where the sound changes. Do not design sound from guesswork.
- If a draft already exists, call `get_item_audio` with `compareWith` set to the draft's path in the library. It will tell you in plain words whether the draft is closer to the reference or further away.

## 1b. Ask how it should feel

Sound measurements cannot tell you what a person feels. Ask the user one multiple-choice
question before building: calm and prestigious, punchy and urgent, warm and human, or
mysterious. Their answer decides shot length, motion and sound. Never guess a feeling.

## 2. Show this plain-language plan (no jargon)

Keep it to six lines. The user must be able to understand every word.

1. **The idea** — what this film is about, in one sentence.
2. **The feeling** — how it should start and how it should end.
3. **The references** — which of the user's videos you are borrowing from, and exactly what you are borrowing (a cut, a sound, a type treatment).
4. **The sound shape** — where it is quiet, where it rises, and the silence before the last line.
5. **The one surprise** — a single moment worth replaying.
6. **The check** — how you will know it is good before rendering.

Then build. Do not add steps the user did not ask for.

## 3. Hard rules — never break these

- **No AI-generated video clips.** Use real footage, free licensed assets (`get_assets` with kind image/audio/font/text) and tested blocks first. Draw a visual in code only as a last resort — hand-drawn gradients and shapes almost always look bad. Never call an AI video generator.
- No purple-blue gradient blobs, no neon glow everywhere, no spinning 3D logos, no generic centered slides. Those are the giveaway of a lazy machine-made video.
- Use only footage, music, fonts and logos the user supplied, or that you fetched with `get_assets` / `get_audio_assets` and can credit correctly. If you cannot confirm the rights, do not use it.
- Never invent a statistic, a quote or a claim about the user's brand. Mark missing copy as `[PLACEHOLDER]`.
- One idea per shot. At most two fonts plus one mono font. One accent colour. Text must be readable on the busiest frame.
- Every cut must have a reason: it lands on a word, a beat, or a visual match. No random wipes.
- Keep the ending quieter than the beginning. Leave a two-beat silence before the final line.

## 4. Finish honestly

Lint the composition, look at actual still frames, fix what looks wrong, then render a draft and measure its sound. Report what you could not verify. Never say "done" about an unchecked video.
