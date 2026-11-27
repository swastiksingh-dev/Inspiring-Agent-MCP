<div align="center">

<img src="web/public/assets/github-banner.png" alt="Inspiring Agent MCP — Give your AI agent taste" width="100%">

# INSPIRING AGENT MCP

**Give your AI agent taste.**

[![npm version](https://img.shields.io/badge/npm-v1.0.0-E8805F)](https://www.npmjs.com/package/inspiring-agent-mcp)
[![license](https://img.shields.io/badge/license-MIT-3E6FB0)](LICENSE)
[![MCP tools](https://img.shields.io/badge/14-MCP%20tools-3E6FB0)](#07--mcp-tools)
[![platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-8A8A8A)](#)

`14 tools` · `3 resources` · `1 prompt` · `HTTP + stdio` · `local + private` · `no telemetry`

</div>

---

## 01 · What it is

A local taste library for AI agents. You collect the references that actually move you — launch videos, UI screenshots, motion slices, photographs, notes — organise them into folders, and write down *why* you like each one. Your agent connects over MCP, reads your taste before it creates anything, and fetches the right references for the job.

It runs entirely on your machine. No accounts, no cloud sync, no telemetry. One background server owns the library so several agents can connect at once.

### Why

Agents produce generic work because they have no taste of their own. Pasting the same links into every conversation is tedious and forgetful. This gives your agent a durable memory of *your* eye: the pacing, the typography, the endings, the things you reject. You approve what it saves, so the library stays yours.

---

## 02 · Quick start

```bash
npx inspiring-agent-mcp
# open http://localhost:4747
```

On first run the dashboard walks you through four steps: choose where your library lives, name your categories, add one reference, copy the connect snippet. Everything can be changed later in Settings.

---

## 03 · Connect your agent

> The agent should call `get_taste_profile` first, then `get_folder` for the relevant category, `get_item` for details, and `log_usage` when it uses a reference.

**OpenCode 2.x** — add to `opencode.json` (project root or `~/.config/opencode/`). The local entry starts the server automatically when OpenCode opens, so nothing has to be launched by hand:

```json
{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "local",
        "command": ["npx", "-y", "inspiring-agent-mcp", "--stdio"]
      }
    }
  }
}
```

When running from this repository before publishing, use `["node", "node_modules/tsx/dist/cli.mjs", "src/cli.ts", "--stdio"]` instead — on Windows, spawning `npx` directly can fail with `ENOENT`. Verify with `opencode mcp list`.

If you prefer a server you start yourself, use a remote entry with the IPv4 address (`localhost` may resolve to IPv6 first and be refused):

```json
{ "mcp": { "servers": { "inspiring-agent": { "type": "remote", "url": "http://127.0.0.1:4747/mcp" } } } }
```

**Claude Code:**

```bash
claude mcp add --transport http inspiring-agent http://localhost:4747/mcp
```

**Cursor** — Settings → MCP → Add new global MCP server:

```json
{
  "mcpServers": {
    "inspiring-agent": { "url": "http://localhost:4747/mcp" }
  }
}
```

Config formats change; check your client's current docs if a connection fails.

---

## 04 · How to organise

Folders on disk mirror categories in the UI. Every folder gets a `taste.md`, and the server merges root → parent → child taste when an agent reads a folder. Write notes like you're talking to a collaborator:

```md
## What I like here
- Fast cuts, oversized type, clean transitions
- Ends on a single logo, no credits crawl

## What I dislike
- Slow intros, stock music, generic gradients

## Keywords
launch, saas, kinetic, restraint
```

A short `why I like it` on each item matters more than a long description — many free models cannot see images, so your words are the fallback. Sidecar `item.json` files keep metadata portable.

---

## 05 · Example workflow

1. Create `Launch Videos / SaaS` and write its `taste.md`.
2. Upload a launch video (or paste a YouTube / X / Pinterest link — it downloads locally and waits in your Inbox as agent work).
3. Approve the reference and add one line about why it works.
4. Tell your agent: *"Use my launch video references and make a new launch video for my app."*
5. Watch the Activity feed as the agent reads the profile, the folder and the item.
6. Approve anything it saves back to the Inbox; mark the outcome good in usage history.

---

## 06 · Features

- **Dashboard** — library grid, folder tree, breadcrumbs, live Activity feed, command palette (`K`), keyboard shortcuts (`/` search, `A`/`D`/`J`/`K` in Inbox).
- **Upload & links** — drag-and-drop multi-file upload, per-file analysis, and link downloads that land in the Inbox with a pixel progress bar. YouTube is fetched with a pure-JS extractor and muxed to sound; X and Pinterest use page metadata; direct media URLs stream straight down.
- **Item detail** — video player with key-frame strip and scene timeline, images with zoom, safe Markdown notes, dominant colours, agent-written badges, usage history and "Copy agent prompt".
- **Taste editor** — autosaving `taste.md` with live preview and inherited-taste chain.
- **Moodboards** — board canvas with drag-in references, per-item notes and agent prompts.
- **Backup** — one-click zip, restore, rescan, trash and export, all from Settings.
- **Motion** — ASCII hero, mascot idle/hop, staggered cards, shared-element detail transitions. Everything respects `prefers-reduced-motion` and the in-app toggle.

---

## 07 · MCP tools

| Tool | Purpose |
|---|---|
| `get_taste_profile` | Root taste + folder overview. **Call this first.** |
| `list_folders` | Folder tree, optionally from a path, with depth. |
| `get_folder` | Folder details + inherited taste + item summaries. |
| `list_items` | Items in a folder with filters and sorting. |
| `search_items` | Full-text search plus filters. |
| `get_item` | Full metadata, frames, contact sheet, absolute paths, usage stats. |
| `get_item_image` | Thumbnail / contact sheet / frame as an image block. |
| `get_moodboard` | Whole board with item details. |
| `list_moodboards` | Board names and counts. |
| `get_random_inspiration` | N random approved references to break a rut. |
| `save_item` | Save into the Inbox for approval. |
| `update_item` | Edit description / tags / why-I-like-it (marked agent-written). |
| `log_usage` | Record what a reference was used for. |
| `create_folder` | Propose a new category. |

**Resources:** `inspiring://taste`, `inspiring://folder/{path}/taste`, `inspiring://moodboard/{id}`.
**Prompt:** `use_my_taste`.

**Transport:** stateless Streamable HTTP at `http://localhost:4747/mcp`, plus a stdio bridge (`npx inspiring-agent-mcp --stdio`). One background server serves many agents; the handshake tells every agent to read taste first. Lists are paginated (default 20, max 100). `get_item_image` returns image blocks; non-vision models can use the contact-sheet path from `get_item`. Agent saves land in the Inbox (auto-approve off), edits are marked agent-written, folders can be proposed, and there are no rename/delete tools. Errors suggest the next step.

---

## 08 · Configuration

| Setting | Default | Notes |
|---|---|---|
| Library location | `~/InspiringAgent` | Pick a folder in onboarding or Settings; the choice survives restarts. Override with `INSPIRING_AGENT_HOME` or `--home`. |
| Port | `4747` | Fixed. A busy port produces a clear error — it is never silently changed. |
| Upload limit | 2048 MB | Editable in Settings. |
| Auto-approve agent saves | off | Editable in Settings, with a folder picker. |
| Link downloads | on | Toggle in Settings. |
| Hide agent badge | off | Toggle in Settings. |
| Theme / reduced motion | dark / off | Editable in Settings. |

---

## 09 · Privacy and security

Everything stays on your machine. The server binds to `127.0.0.1` only, validates Host/Origin headers against DNS rebinding, confines every file path to the library, sanitises names, blocks executables, and sends no telemetry. The only outbound requests are the link downloads you trigger and the optional downloader/update check.

---

## 10 · Link downloads

Paste an X, YouTube or Pinterest link in the upload card and the media is fetched locally, analysed, and placed in your Inbox for approval. Sites change often; if a download fails, update the downloader in Settings or upload the file instead. For personal reference use only — respect platform terms and copyright.

---

## 11 · FAQ

**Port 4747 is busy.** Stop the other process (`netstat -ano | findstr :4747` on Windows, `lsof -i :4747` on macOS/Linux). The port is deliberately fixed.

**An agent can't connect.** Run `opencode mcp list` (or your client's equivalent) and confirm the URL is `http://localhost:4747/mcp`. Check that the server is still running.

**A download failed.** Update the downloader in Settings, then retry. Direct media URLs and Pinterest/X metadata usually work even when the downloader cannot be fetched.

**No sound in a YouTube reference.** Re-paste the link — newer downloads combine the separate video and audio streams into one AAC-sound file.

---

## 12 · Contributing & roadmap

Issues and pull requests are welcome. Next up: semantic search, optional bring-your-own-model descriptions, palette and font libraries, and shareable taste packs.

## 13 · License

MIT — see [LICENSE](LICENSE).
