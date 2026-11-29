---
name: editor-sound-and-pacing
description: Sound design, music structure, beat-synced cutting, voiceover handling, and loudness targets for premium launch films. Load when planning rhythm or mixing audio.
---

# Sound and Pacing

Picture cuts should feel **inevitable** because sound has already told the viewer where they are going.

## Audio architecture

| Track | Role | Level (relative) |
|-------|------|------------------|
| Music bed | Emotional spine; builds across acts | 0 dB reference |
| Voiceover / narration (if any) | Always on top | +3 to +6 dB over music; duck music 6-9 dB under speech |
| Impacts / hits | Mark flash transitions and key words | -3 dB |
| Risers / swells | Pre-load a cut 0.5-1.5 s before it | -6 dB |
| Foley / textures | Paper rustle, film gate flutter, ambience | -12 to -18 dB |

Only use music, SFX, and voices the user supplied or that are clearly licensed. If none are provided, build the edit to a placeholder click track, say so, and leave labelled audio slots (`assets/audio/music.wav`, `assets/audio/sfx/*.wav`) ready for the user to drop in. `npx hyperframes tts` can generate voiceover when the user wants it.

## Music structure for the four acts

| Act | Sound |
|-----|-------|
| Open | Near silence; a single sustained tone or soft pad, paper-texture foley. Space |
| Provocation | Pulse enters. Add one layer every ~4 s. Cut on strong beats; words land on the 1 |
| Proof | Pulse drops out or thins; warmer melodic elements, wider reverb. Let shots breathe |
| Sign-off | Final swell, then a clean resolve into silence under the end line; the mark lands in near-quiet |

A **two-beat silence** just before the final line is the single most effective "premium" move. Use it.

## Beat-synced editing workflow

1. Get the BPM and beat grid: `ffmpeg`/`aubio`/`librosa` (if available), or tap-count from a waveform. Write beat times into a JS array.
2. Quantise cuts to beats (or half-beats in the fast section). Words land on beats; transitions land one frame **before** the beat so the hit feels punchy.
3. For long shots, place a visual event (push-in start, label reveal) on a bar line.
4. Keep a `BEATS` array in `index.html` and build the timeline from it so changing music means changing one array.

```js
const BPM = 96, SPB = 60 / BPM;           // seconds per beat
const beat = n => +(n * SPB).toFixed(3);   // beat n -> seconds
```

## Voiceover handling

- Transcribe with `npx hyperframes transcribe` and use word timings to drive on-screen text.
- Sentence breaks become shot changes; emphasised words get the flash or hit.
- Duck music automatically in the timeline: animate `data-volume`-equivalent via the audio clip's level plan (split the music into segments if needed) so the dip is deterministic.

## Loudness and delivery

- Target **-16 to -14 LUFS integrated** for web/social, **-23 LUFS** for broadcast/film-style delivery (the reference film measures about -23 LUFS integrated with a loudness range near 6 LU).
- True peak ≤ **-1 dBTP**.
- Check with: `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` and read the summary.
- Add 10 ms fades on every audio clip boundary to avoid clicks.

## Pacing checklist

- [ ] Is there at least one breath (shot ≥ 3 s) every ~15 s?
- [ ] Does energy rise across Act 2 (shots get shorter or denser)?
- [ ] Does the film end quieter than it began?
- [ ] Is every flash/hit aligned to a musical event?
- [ ] Is there silence before the last line?
