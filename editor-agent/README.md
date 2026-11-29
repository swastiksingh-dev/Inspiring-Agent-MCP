# Editor — a video-editing agent for OpenCode v2

**Editor** builds cinematic launch films and brand videos as [HyperFrames](https://hyperframes.heygen.com) compositions (HTML + GSAP) and renders them to MP4. Its taste was trained on a reference launch film: warm paper bookends, rapid single-word kinetic type over analog-looking footage, mono project labels, film grain, and a quiet, confident ending. Details in `reference/style-analysis.md`.

## What's inside

```
.opencode/
  agents/editor.md                     the agent (system prompt, mode: primary)
  skills/
    editor-style-bible/                look, palette, type, structure, anti-patterns
    editor-hyperframes-craft/          composition contract, lint-verified rules, loop
    editor-motion-and-type/            kinetic type recipes, transitions, camera moves
    editor-texture-and-grade/          grain, grade, halation, leaks, vignette
    editor-sound-and-pacing/           music structure, beat sync, loudness
    editor-qa-and-render/              review checklist, render presets, delivery
scripts/
  setup.sh                             prerequisite check + official HyperFrames skills
  analyze-video.sh                     metadata, cuts, contact sheet, loudness, palette
  qa-frames.sh                         stills + contact sheet from a render
templates/launch-film/                 22 s starter composition (index.html + assets/)
reference/                             style analysis + contact sheet of the reference film
AGENTS.md                              project rules for OpenCode
install.sh                             project or global install
opencode.example.jsonc                 optional config
```

## Install

Requirements: **Node.js 22+**, **FFmpeg**, and a Chrome install for local rendering (or Docker). Python 3 + Pillow is optional (for QA contact sheets).

**Option A: per project (simplest).** Unzip into your video project folder, then:
```bash
bash scripts/setup.sh        # checks prerequisites, offers to install the official HyperFrames skills
opencode                     # press Tab to choose the "editor" agent
```
**Option B: global.**
```bash
bash install.sh --global
```
This puts the agent and skills in `~/.config/opencode/` and the kit files in `~/.config/opencode/editor-kit/`.

## Use

Put footage, audio, fonts and logos in `assets/`, then ask Editor for what you want:

> Make a 45-second launch film for [product]. Footage is in assets/footage. Tone: hopeful, human, cinematic. Use the questions "..." as the kinetic text. 1920x1080, 24 fps.

> Analyse `reference.mp4` with your analysis script and build something with the same energy for my company.

Editor will analyse inputs, show a shot-by-shot plan, build from `templates/launch-film`, lint, inspect still frames, and render with `npx hyperframes render`.

## Honest notes

- I (the assistant that built this kit) checked the starter template with the real `npx hyperframes lint` (0 errors). I could **not** do a full render in my sandbox because it has no Chrome, so run a first render on your machine: `npx hyperframes render -q draft`.
- The agent loads its skills on demand; OpenCode v2 discovers `.opencode/skills/<id>/SKILL.md` automatically. If a skill is not found, check your skill permissions.
- No model is pinned. Editor uses whatever model you have selected in OpenCode. A strong reasoning model gives the best taste and fewest lint cycles.
- The kit ships no footage, music, or licensed fonts. Fonts default to Google Fonts (Newsreader, JetBrains Mono, Archivo). Add licensed faces with `@font-face`.
- "Shock everyone" comes from the process (plan, taste rules, finishing stack, QA), not magic. Great footage and a clear idea still matter most.
