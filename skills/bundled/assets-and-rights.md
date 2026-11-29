---
name: assets-and-rights
description: How to fetch free, licensed images and audio with get_assets and get_audio_assets, and the credit rules that keep the user's video safe to publish.
---

# Assets and Rights

The user's library comes first. Only look outside it when they want more imagery or sound.

## Images

```
get_assets({ query: "warm film grain texture", license: "cc0", limit: 8 })
```

## Music and sound effects

```
get_audio_assets({ query: "soft rising pulse", license: "cc0", limit: 8 })
```

Both tools search Openverse — a free, public catalogue of Creative Commons and public-domain work. No account, no API key, no payment. A request is made only when you call the tool.

## Reading a result

Each result contains:

- `title` — what the item is called
- `url` — the file to download
- `thumbnail` — a small preview
- `license` / `licenseVersion` — what you are allowed to do
- `creator` / `source` — who made it and where it came from
- `attribution` — a ready-made credit line

## Rules

1. Prefer `cc0` or `pdm` (public domain) — no credit required.
2. If the license is `by` or `by-sa`, **the credit must appear in the video or its description**. Use the `attribution` string the tool returns. Share-alike may require the finished work to carry the same license — tell the user before using it.
3. Never crop a logo or trademark into the video, and never recreate someone else's brand mark.
4. If the rights are unclear, do not use the asset. Say: "I couldn't confirm the rights, so I left that slot empty."
5. Download the file into the project's `assets/` folder before rendering. The composition must not depend on a live network at render time.
6. Keep a short list of every external asset and its credit, and include it in the final report.
