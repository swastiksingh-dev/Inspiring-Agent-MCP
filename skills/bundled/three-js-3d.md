---
name: three-js-3d
description: Restrained Three.js and 3D guidance for video compositions — when 3D earns its place, deterministic rendering, and the spinning-logo anti-pattern.
---

# 3D in a video edit

3D is a spice, not a main course. If a shot does not need depth, use a flat layer — it renders faster and looks more deliberate.

## When 3D earns its place

- A physical object the story needs (a product, a sphere, a simple symbol) seen from a shifting angle.
- A depth transition between two flat shots, if it is the film's one signature move.
- A slow parallax field behind type, at very low contrast.

Never: a spinning logo, a rotating wireframe globe with no meaning, a glowing 3D text fly-through. Those are the stock "AI video" look.

## Deterministic rules

- Render 3D into the timeline: drive camera position and object rotation from the paused GSAP timeline, never from `requestAnimationFrame` alone.
- Fix the pixel ratio (`Math.min(devicePixelRatio, 2)`) and the canvas size. A resize between frames breaks the render.
- Preload every texture and font before the first seek; no network fetches during render.
- Seed any scatter or particles. Identical frame requests must produce identical pixels.
- Keep geometry and shadows cheap. If a 3-second test render crawls, simplify rather than waiting.

## How to fit it into HyperFrames

Put the canvas on its own track as a `div.clip` with `data-start` / `data-duration`. Register the Three.js scene in the same composition script that owns `window.__timelines[id]`, and let the timeline set the camera values. Take stills at the start, middle and end of the 3D shot before rendering.

## Quality checks

- Does the 3D shot look like it belongs to the same film as the flat shots? Match the grade and grain.
- Is there one clear focal point per frame?
- Does the shot have a reason to exist in the story? If not, cut it.
