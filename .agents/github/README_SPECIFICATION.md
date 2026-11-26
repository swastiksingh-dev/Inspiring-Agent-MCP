# GitHub — README Specification

> **Purpose:** the complete README structure + copy guidance for the built repo.
> **Written in:** Session 3, from the **real implemented product** (real screenshots, real
> commands). **Rule:** never claim features exist before they do; never invent badges/metrics.
> **Source:** PRD §12 (required order). **Requirements:** FR-PRODUCT-05 (connect snippets).

## 1. Required section order (PRD §12 — do not reorder)

1. **Banner** (`assets/banner.png`, 1600×600) + title + tagline (*Give your AI agent taste.*)
   + badges (npm version, license, build status — **only real badges**; no stars/downloads
   until they exist).
2. **Demo GIF** (10–15 s real screen capture: drag video in → frames appear → prompt in
   OpenCode → Activity lights up). GIF + MP4 versions.
3. **What it is** (3 sentences) + a "why" paragraph (generic output → taste library).
4. **Quick start** (3 commands max):
   ```bash
   npx inspiring-agent-mcp
   # open http://localhost:4747
   ```
5. **Connect your agent** — tabs/sections for OpenCode, Claude Code, Cursor, generic stdio.
   *Verify each config format against current docs before writing* (see RESEARCH_NOTES.md
   for the OpenCode shape; re-verify Claude Code/Cursor at Session 3 time).
6. **How to organise** — folders, `taste.md`, tips for writing good "why I like it" notes
   (link to `docs/writing-taste.md`).
7. **Example workflow** — "make a launch video from my references" (the central story,
   PROJECT_BRIEF.md §3, with screenshots).
8. **Features** — list with screenshots (library, taste inheritance, analysis/contact sheet,
   inbox, moodboards, activity, backup).
9. **MCP tools reference** — table of all 14 tools (from `backend/MCP_SPECIFICATION.md`).
10. **Configuration** — env vars, library location, upload limits, settings table.
11. **Privacy and security** — local-only, no telemetry, localhost binding, Origin/Host checks.
12. **Link download note + legal disclaimer** — personal reference use only; users are
    responsible for platform terms and copyright (PRD §8.4).
13. **FAQ and troubleshooting** — port busy, ffmpeg issue, downloader broken, DB rebuild/rescan.
14. **Contributing, roadmap** (AI descriptions, semantic search, palettes/fonts — future work),
    **license** (MIT).

## 2. Copy guidance

- **Voice:** concise, technical, warm. Short paragraphs, scannable headers, code blocks for
  every command/snippet. No marketing fluff, no invented numbers.
- **Screenshots:** real dashboard captures at 1920×1080 (`assets/og-dashboard.png` frame).
  Alt text on every image. Keep the README < ~400 lines (link to `docs/` for depth).
- **Snippets (verify at Session 3 time — formats change):**

  OpenCode (`opencode.json`, remote type — verified 2026-11-26, re-verify):
  ```json
  { "mcp": { "inspiring-agent": { "type": "remote", "url": "http://localhost:4747/mcp", "enabled": true } } }
  ```
  Stdio (generic / Claude Desktop style — verify): `npx inspiring-agent-mcp --stdio`.
  Claude Code / Cursor: use their current documented MCP config shape at publish time;
  if unverified, say so in the README rather than printing a guessed format.

- **Badges:** `npm version` + `license MIT` + CI build status only. No stars/downloads/test
  badges until real. Shields.io with the real repo URL.
- **Demo GIF:** record the real dashboard (PRD §11 Prompt 8). If recording is not possible,
  ship without it and note "demo coming soon" — never fake a GIF.
