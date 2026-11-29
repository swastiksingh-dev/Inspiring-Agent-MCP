# Changelog

All notable changes to Inspiring Agent MCP are recorded here. Dates are when the
work landed in the local repository. The npm package has **not** been published
yet; publishing and the GitHub release are owner-run steps.

## [1.0.0] - 2026-11-29

### Added

- Local-first taste library: unlimited folders with `taste.md` inheritance,
  portable `item.json` sidecars, full-text search, moodboards, usage history,
  trash/restore, backup/restore and rescan.
- Deterministic media analysis with no AI model: key frames, contact sheets,
  dominant colours, audio reports and sound maps, and best-effort PDF previews.
- MCP surface: 29 tools, 3 resources and the `use_my_taste` prompt, available
  over Streamable HTTP at `http://127.0.0.1:4747/mcp` and through a stdio bridge.
- Dashboard: library, folder, item detail, Inbox, Moodboards, Activity,
  Settings/Backup, Skill and three-step onboarding screens.
- Opt-in in-app AI connection with an encrypted-at-rest key, multiple-choice
  questions and reviewed proposals (nothing is written until Apply).
- Optional local sound engine, tested motion recipes and a final `check_my_edit`
  gate before rendering.
- Bundled editing guides and locally licensed OFL fonts; keyless Openverse
  image/audio search with attribution.
- CLI diagnostics: `inspiring-agent doctor`, `--version`/`-v` and the `-h`
  help alias.

### Changed

- Key-frame selection spreads up to 12 frames across the whole film, drops
  near-duplicates and near-blank frames, and keeps distant repeated shots
  (opening/end cards).
- Contact sheets are ≤1600 px four-column storyboards with frame, time and
  reason labels plus a coverage timeline; time-window sheets are composed from
  cached frames.
- Library location defaults for a fresh install to
  `~/.inspiring-agent/Inspiring-Labs`; an existing saved pointer or
  `INSPIRING_AGENT_HOME` still takes precedence.

### Fixed

- Sound reuse comparisons no longer write `audio.json` / `sound-map.jpg` into
  the draft's analysis cache.
- Startup makes no external network call; assistant config snippets and
  package contents are kept local.

### Notes

- Private/local by design: no accounts, no telemetry and no startup call.
  User-triggered link downloads, Openverse searches and a configured AI
  endpoint can make outbound requests.
- Known issues and unverified items are recorded in `docs/COMPACT_HANDOFF.md`
  and the Phase 2 coordination log, not hidden here.
