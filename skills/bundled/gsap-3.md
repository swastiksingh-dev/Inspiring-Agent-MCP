---
name: gsap-3
description: Current GSAP 3 rules for building seekable, deterministic video animations — eases, timelines, staggers and the properties that are safe to animate frame by frame.
---

# GSAP 3 for rendered video

GSAP drives the animation, but a rendered video is **seeked frame by frame**, not played in real time. That changes the rules.

## The timeline contract

```js
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
// ... tweens with explicit absolute positions ...
tl.set({}, {}, TOTAL_SECONDS);          // keep the timeline as long as the edit
window.__timelines["main"] = tl;        // key MUST match data-composition-id
```

- One paused timeline per composition. Never let it run on its own.
- Give every tween an absolute position (a number in seconds). No accidental sequencing.
- No `Date.now()`, no unseeded `Math.random()`, no CSS `@keyframes`, no network calls at render time.
- Use a seeded PRNG for scatter/grain. The template ships `mulberry32`.

## Eases that read as expensive

| Name | GSAP ease | Use |
|---|---|---|
| Settle | `power3.out` | Text arriving, most things |
| Snap | `expo.out` | A hard hit on a beat |
| Breath | `sine.inOut` | Slow pushes, drifts, fades |
| Exit | `power2.in` | Anything leaving |
| Drift | `none` | Continuous slow camera motion only |

Durations: micro `0.12–0.2 s`, text in `0.5–0.9 s`, text out `0.25–0.4 s`, camera drift = whole shot.

## Safe properties

Animate `x`, `y`, `scale`, `rotation`, `opacity`, `filter`, `clipPath`.

Do **not** animate `letterSpacing`, `width`, `height`, `top`, `left` or `fontSize` — they snap to whole pixels when the renderer seeks frame by frame and will stutter.

## Common traps

- `fromTo()` called repeatedly on the same element: GSAP applies the from-values at author time. Set the resting state in CSS (`opacity: 0`) and use `.to()` only.
- Text wraps differently in the render: wait for `document.fonts.ready`, fix widths, set `white-space`.
- Flickering grain: drive the seed from the timeline, not from wall-clock time.
- Pin CDN versions, e.g. `gsap@3.12.5`, or vendor the file locally for offline renders.

Verify flags and versions against the installed CLI/docs before relying on them.
