# Project Brief — Inspiring Agent MCP

> **Purpose:** the 2-page "why" behind everything. Read this before any spec.
> **Source:** PRD.md §1–§4, §15–§17. Where this brief and a spec disagree, the spec wins
> on detail; this brief wins on intent.

## 1. One-sentence pitch

Inspiring Agent MCP is a **local-first creative inspiration and taste library for AI agents**:
you collect visual references, organise them the way you think, describe *why* you like them,
and any connected agent can retrieve them through MCP so its output has **your taste, not
generic taste**.

**Tagline:** *Give your AI agent taste.*

## 2. The problem

AI agents generate generic output because they have no taste of their own. A person *can*
show an agent a reference ("make it like this launch video"), but today that means pasting
links and files every time, in every session, and the agent forgets. There is no durable,
organised, agent-readable memory of what the user likes and why.

## 3. The central experience (the product in one story)

1. A user discovers an impressive product launch video on X/Twitter.
2. They save it to Inspiring Agent MCP, organise it inside `Launch Videos/SaaS`, and write in
   that folder's `taste.md`: *"I like its fast cuts, oversized typography, clean transitions
   and the way it ends with a single logo."*
3. Later they tell their OpenCode agent: *"Create a launch video for my application using
   my launch video references."*
4. The agent (via MCP) calls `get_taste_profile` first, then `get_folder` for
   `Launch Videos/SaaS` (receiving inherited taste: root → parent → child), discovers
   relevant references with `list_items` / `search_items`, inspects them with `get_item`
   and `get_item_image` (contact sheet + key frames), and uses them in its creative workflow.
5. The agent calls `log_usage` ("used for: launch video for App X"). If it saves its result
   with `save_item`, the item lands in the **Inbox** for the user to approve.

**Every architectural choice in this pack exists to make this story work smoothly.**
If a design decision makes this story harder, it is probably wrong.

## 4. Who it is for

- **Primary:** a creator/developer using free/open models in OpenCode (or similar) who wants
  better visual output without paying for frontier models or cloud services.
- **Secondary:** anyone using Claude Code, Cursor, Cline, or any MCP-capable client.

It is a **personal, single-user, local** tool. There are no accounts, no sharing, no teams.

## 5. Goals (v1) — from PRD §2

- Local-only, private, no accounts, no telemetry.
- Fixed dashboard address: `http://localhost:4747` (bind `127.0.0.1`).
- User-defined categories/subcategories, unlimited depth (UI recommends ≤4 levels).
- A `taste.md` in every folder, editable in the dashboard, with root→child inheritance.
- Upload images, videos, GIFs, PDFs, text notes. Paste X/Twitter or YouTube links to download.
- Automatic, **no-AI** analysis: key frames, scene cuts, duration, colors, dimensions.
- Agents can read, search, and save (saves → Inbox for approval).
- Moodboards, usage history, good/bad feedback, tags, ratings, one-click backup/restore.
- A dashboard that looks premium, with real motion design (not a generic admin template).
- Published on npm; runs with one command (`npx inspiring-agent-mcp`); polished GitHub README.

## 6. Non-goals (v1) — binding

Do **not** build these in v1. Classify them as future work if you are tempted:

- No built-in AI-written descriptions (the *connected* agent may write them via `update_item`).
- No semantic/embedding search.
- No cloud sync, accounts, or multi-user functionality.
- No font/palette libraries or audio-specific features.
- No browser extension, tray app, or shareable taste packs (roadmap, PRD §17).

## 7. Key product principles

1. **Local-first and private.** Files on disk the user can open in Finder/Explorer.
   The database is a rebuildable index, never the only copy of anything important.
2. **Taste is the data.** `taste.md` inheritance + `why_i_like` notes matter as much as files.
   Design every screen and tool to surface them.
3. **Agents are first-class readers.** Every list is paginated, every description says
   *when to call this*, every error suggests the fix. Many free models cannot see images —
   contact sheets + text notes are the fallback, not an afterthought.
4. **Humans stay in control.** Agent writes go to the Inbox. Deletes go to trash.
   Nothing is silently overwritten or permanently removed.
5. **Failures never block.** Analysis failure, link-download failure, or a busy port must
   produce a clear, actionable message — never a crash or a silent skip.
6. **Premium feel, calm surface.** Retro-terminal meets pixel-art identity; motion with
   restraint; every animation has a reason (see `frontend/MOTION_DESIGN.md`).

## 8. What success looks like (v1 done)

The 7-step acceptance story in `engineering/ACCEPTANCE_CRITERIA.md` (PRD §15) passes
end-to-end on a clean machine: install → onboard → save a video → connect OpenCode →
agent reads taste + references → agent saves a result → user approves in Inbox →
usage marked good. If all seven steps work smoothly, v1 is done.

## 9. Distribution

- **GitHub** (open source, MIT) + **npm** (`inspiring-agent-mcp`, CLI `inspiring-agent`).
- npm name verified **available** on 2026-11-26 (`npm view` → 404 Not Found). Re-verify at
  publish time; fallback is a scoped name (`@<username>/inspiring-agent-mcp`).
- One command to run: `npx inspiring-agent-mcp`. Dashboard at `http://localhost:4747`.
  Stdio bridge: `npx inspiring-agent-mcp --stdio`.

## 10. Roadmap after v1 (do not build now)

Optional AI auto-descriptions (bring-your-own-model), semantic search, color-palette and
font libraries, audio references, browser extension for one-click save from X/YouTube,
shareable taste packs (export/import folders), Windows/macOS tray app. (PRD §17)
