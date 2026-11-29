---
name: editor-qa-and-render
description: The review checklist, still-frame QA process, and render/export guidance for Editor. Load before declaring any video finished.
---

# QA and Render

Nothing ships until it has been **linted, looked at, and measured**.

## Step 1: Lint and structural checks

```bash
npx hyperframes lint
```
Fix all errors. Read all warnings; justify any you leave. Then confirm manually:

- [ ] Every timed visible element has `class="clip"` and is a direct child of root
- [ ] No two clips overlap on the same track
- [ ] `window.__timelines[<id>]` key matches `data-composition-id`
- [ ] Timeline length ≥ `data-duration` (padded with `tl.set({}, {}, total)`)
- [ ] No `Date.now()`, unseeded `Math.random()`, or CSS keyframe animations
- [ ] All media paths resolve; images resized; fonts load

## Step 2: Look at frames (mandatory)

Run `scripts/qa-frames.sh` (see script header for usage), or use `npx hyperframes snapshot` if available in your CLI version. Capture stills at:

1. First frame and last frame
2. One frame before and one frame after every cut
3. The midpoint of every text animation
4. The peak frame of every flash/leak transition
5. Three random mid-scene frames

View them. For each, check:

- **Legibility:** can you read the text on the busiest part of the frame within 0.5 s?
- **Safe margins:** nothing within 6% of the edge
- **Focal point:** text is not covering a face/eye/key action
- **Consistency:** grade, grain, and type scale look like one film
- **Edges:** no black borders from scaled/moved footage
- **Polish:** no mid-transition frames that look broken (half-faded text, jittery positions)

Make a short fix list, apply it, re-snapshot the affected frames.

## Step 3: Director's review (be honest and hard)

Score each 1-5. Anything under 4 gets fixed before render.

| Criterion | Question |
|-----------|----------|
| Hook | Is there an arresting image or idea in the first 3 seconds? |
| Clarity | Could a stranger state the message after one viewing? |
| Rhythm | Is there contrast between fast and slow? |
| Taste | Is every effect earning its place? Would removing it hurt? |
| Texture | Does it feel filmed, not rendered? |
| Type | Is typography confident and consistent? |
| Wow | Is there at least one moment people will replay or share? |
| Landing | Is the final shot clean and memorable? |

## Step 4: Render

```bash
npx hyperframes render --help               # confirm current flags first
npx hyperframes render -q draft -o draft.mp4   # fast timing/sync check
npx hyperframes render -q delivery -o final.mp4 # high quality final ("looks" is the default, CRF 16)
npx hyperframes render -f 24 -o final.mp4      # set frame rate (24/25/30/50/60)
npx hyperframes render --start 10 --end 20 -o clip.mp4  # render just a range
```
Other formats: `--format webm|mov|gif|png-sequence|hls`. Local rendering needs Chrome (`npx hyperframes browser ensure`, or set `HYPERFRAMES_BROWSER_PATH`) or Docker (`--docker`).

Workflow: render a **draft** (low quality / lower resolution) to check timing and sync, then a **final** at full quality. Cloud (HeyGen-hosted) and AWS Lambda rendering exist for long or heavy projects; use them only if the user has set them up.

Delivery specs (confirm with the user):

| Target | Resolution | FPS | Notes |
|--------|-----------|-----|-------|
| Web / YouTube | 1920x1080 | 30 (or 24 for a filmic feel) | H.264, AAC 48 kHz |
| Reference-style launch film | 1280x720 or 1920x1080 | 25 or 24 | -23 LUFS if broadcast-style |
| Vertical social | 1080x1920 | 30 | Re-lay safe areas: keep text out of top 12% and bottom 18% |
| Square | 1080x1080 | 30 | |

## Step 5: Post-render verification

```bash
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of default=nw=1 out.mp4
ffmpeg -i out.mp4 -af ebur128=peak=true -f null - 2>&1 | tail -12
```
Confirm duration, resolution, frame rate, audio present, loudness, and peaks. Pull 4-6 frames from the final MP4 (not the preview) and look at them.

## Final report format

```
Concept: <one line>
Runtime / specs: <duration> | <WxH> @ <fps> | <loudness>
Signature moves: <2-3 bullets>
Files: <project path>, <mp4 path>
Re-render: <exact command>
Notes / assumptions: <placeholders, missing assets, licensing flags>
```
