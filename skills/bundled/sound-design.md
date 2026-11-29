---
name: sound-design
description: Sound-first editing. Use the measured sound report from get_item_audio, reuse the reference's sound shape, fetch licensed audio with get_audio_assets, and verify the draft's mix instead of guessing.
---

# Sound Design — half the picture

The most common failure is making a video that sounds worse than the reference. Fix it by **measuring, then copying the shape, then checking your own draft**.

## 1. Read the reference, never guess

`video analysis` produces a plain-language sound report. Call:

```
get_item_audio({ itemId: "<id from search_items>", detail: "brief" })
```

Brief is enough for most decisions. Use `detail: "full"` only when you need the beat grid, silence positions or the loudness timeline.

The report gives you: the kind of audio, its loudness, the silent gaps, an **estimated** beat (always call it an estimate), and the moments where the sound changes. It returns a `reusePlan` in plain words and a `feel` object with a **feel narration** — sentences like an editor would say them ("like a held breath", "the pulse wakes up", "it falls away"). Use those words when you talk to the user.

Numbers cannot tell you what a person feels. Before building, ask the user which feeling they want (calm and prestigious / punchy and urgent / warm and human / mysterious) and let that answer decide shot length, motion and sound.

## 2. Copy the shape, not the exact file

- Match the reference's dynamic shape: quiet open → rising energy → a moment that breathes → a quiet landing.
- Put the two-beat silence just before the final line. It is the cheapest way to make an edit feel expensive.
- Cut on the measured beat grid. Land words on beats; place the visual hit one frame *before* the beat so it feels punchy.
- Reuse the sound-change moments from the report as cut points when the picture also changes there.

## 3. Get sounds legally

1. First use whatever the user supplied (`assets/audio/`).
2. If they supplied nothing, fetch licensed audio with:
   ```
   get_audio_assets({ query: "warm cinematic pulse", license: "cc0", limit: 8 })
   ```
   Prefer `cc0` or `pdm` when possible. Include the returned `attribution` wherever the license requires it.
3. Never invent a track, a riser or a whoosh out of thin air, and never use a sound whose rights you cannot confirm.
4. Label empty audio slots clearly (`assets/audio/music.wav`, `assets/audio/sfx/*.wav`) and tell the user they need to drop their own file in.

## 4. Mix targets

| Purpose | Target |
|---|---|
| Web / social | -16 to -14 LUFS integrated, true peak ≤ -1 dBTP |
| Film-style / broadcast | -23 LUFS integrated, quieter opening and ending |
| Voiceover | +3 to +6 dB over the music; duck the music 6-9 dB under speech |

Add 10 ms fades at every audio boundary so there are no clicks. Do not raise the whole mix to hide a weak arrangement — fix the arrangement instead.

## 5. Check your own draft

Put the draft in the library, then:

```
get_item_audio({ itemId: "<reference id>", compareWith: "library/Drafts/my-draft.mp4" })
```

The `comparison` field tells you in plain words what got louder, what silences disappeared, and whether the draft follows the reference's shape. Fix the biggest difference and check again. If a draft has no audio, say so plainly instead of pretending it passed.

## 6. Sound checklist

- [ ] Did I read the reference's sound report before designing?
- [ ] Do my cuts land on the beat grid I measured?
- [ ] Is there a two-beat silence before the last line?
- [ ] Does the film end quieter than it starts?
- [ ] Is every sound either supplied by the user or properly licensed and credited?
- [ ] Did I compare the draft against the reference and fix the biggest gap?
