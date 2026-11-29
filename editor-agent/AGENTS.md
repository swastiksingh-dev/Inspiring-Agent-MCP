# Editor project rules

This project is set up for the **Editor** video agent (OpenCode v2). Select it with Tab in the OpenCode TUI, or run `opencode --agent editor`.

- Videos are built as HyperFrames compositions (HTML + GSAP). Source of truth for framework details: https://hyperframes.heygen.com and the official skills (`npx skills add heygen-com/hyperframes`).
- Start every video from `templates/launch-film/`.
- Analyse reference/source footage with `scripts/analyze-video.sh`.
- Review rendered output with `scripts/qa-frames.sh`.
- Style reference: `reference/style-analysis.md`.
- Always: lint, look at stills, then render. Report honestly if something could not be verified.
- Put footage in `assets/footage/`, audio in `assets/audio/`, fonts in `assets/fonts/`, logos in `assets/logos/`.
