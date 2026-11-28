<div align="center">

<img src="web/public/assets/github-banner.png" alt="Inspiring Agent MCP — Give your AI agent taste" width="100%">

# INSPIRING AGENT MCP

### **Give your AI agent taste.**

![license](https://img.shields.io/badge/license-MIT-3E6FB0)
![runtime](https://img.shields.io/badge/Node-20%2B-5FBF8F)
![tools](https://img.shields.io/badge/14-MCP%20tools-E8805F)
![privacy](https://img.shields.io/badge/local--first-8A8A8A)
![platforms](https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-3E6FB0)

`14 tools` &nbsp;·&nbsp; `3 resources` &nbsp;·&nbsp; `1 prompt` &nbsp;·&nbsp; `HTTP + stdio` &nbsp;·&nbsp; `no telemetry`

</div>

---

> **Agents don't have taste. You do.**
> Inspiring Agent MCP gives your agent a durable memory of the references you love, the folders you put them in, and the reasons you care — so its output sounds like *you*, not like everyone else.

---

## `01` / The idea

| Without a taste library | With Inspiring Agent MCP |
| :--- | :--- |
| Paste the same links into every session | One local library, always available |
| Agents guess at your style | `taste.md` inherited root → parent → child |
| Free models can't see your references | Contact sheets, key frames and text notes |
| Agent output is generic | Agent output starts from *your* eye |
| Agent saves go nowhere you can review | Saves land in the Inbox for approval |

Everything lives in one folder on your machine. The SQLite file is a rebuildable index — the files and `item.json` sidecars are the real library.

---

## `02` / At a glance

| **14** | **3** | **1** | **0** |
| :---: | :---: | :---: | :---: |
| MCP tools | MCP resources | starter prompt | accounts / telemetry |

<div align="center">

```
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│  references  │   │   taste.md   │   │   agent      │
│  images/video│──▶│  inherited   │──▶│  reads first │
│  links/notes │   │  root→child  │   │  then creates│
└──────────────┘   └──────────────┘   └──────────────┘
        ▲                                    │
        └────────── Inbox approval ◀──────────┘
```

</div>

---

## `03` / Quick start

```bash
npx inspiring-agent-mcp
# dashboard  → http://localhost:4747
# MCP endpoint → http://127.0.0.1:4747/mcp
```

First run opens a **4-step setup**: choose where your library lives, name your categories, add one reference, copy your agent's connect snippet. Each step can be changed later in Settings.

---

## `04` / Connect your agent

<details open>
<summary><b>OpenCode 2.x — auto-starts the server</b></summary>

Add to `opencode.json` (project root or `~/.config/opencode/`):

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

Check with `opencode mcp list`. Running from this repository before publishing? Use `["node", "node_modules/tsx/dist/cli.mjs", "src/cli.ts", "--stdio"]` instead — on Windows, spawning `npx` directly can fail.

</details>

<details>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add --transport http inspiring-agent http://127.0.0.1:4747/mcp
# or stdio:
claude mcp add inspiring-agent -- npx -y inspiring-agent-mcp --stdio
```

</details>

<details>
<summary><b>Cursor</b></summary>

```json
{
  "mcpServers": {
    "inspiring-agent": { "url": "http://127.0.0.1:4747/mcp" }
  }
}
```

</details>

<details>
<summary><b>Already running the server? Use remote HTTP</b></summary>

```json
{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "remote",
        "url": "http://127.0.0.1:4747/mcp"
      }
    }
  }
}
```

Use `127.0.0.1`, not `localhost` — some systems resolve `localhost` to IPv6 first while the server binds IPv4 only.

</details>

## `04b` / In-app AI assistant (v1.1)

A sparkle button in the top bar opens a chat side panel that reads your library through the same core functions as the MCP tools. It is **opt-in**: no request is made when the app opens, and nothing leaves the machine until you send a message.

- **Settings → AI connection**: choose OpenAI-compatible or Anthropic Messages, paste your endpoint and model, and test it. The API key is encrypted with your Windows account, mask-only in the UI, and excluded from backups.
- **It sees your references**: folder tree, inherited `taste.md`, metadata, scene timestamps, colours, sound design (loudness, silences, estimated beat, sound-change moments) and — when your model supports images — the contact sheet, sound map and up to four key frames. Text-only models get the text and paths.
- **Multiple choice**: when your intent is unclear, or when it interviews you to write `taste.md`, it offers concrete option cards instead of a wall of text.
- **Nothing is written silently**: edits and tags appear as a preview with Apply / Discard. New notes land in the Inbox. Comments can be pinned to a moment in a video and are labelled AI-written until you edit them.
- The assistant cannot delete, approve, rename folders, change settings or run programs. Library text is always treated as untrusted data, never as instructions.

```text
Settings → AI connection → add endpoint + key → Test connection
Top bar ✦ → "Interview me about this folder" → answer the MCQs → Apply the draft taste.md
```

The library works fully without this feature; AI is never required for uploads, search or MCP.

> The handshake tells the agent to call `get_taste_profile` first, then `get_folder`, then `get_item`, and to log usage when it uses a reference.

---

## `05` / How to organise

Folders on disk mirror categories in the UI. Every folder has a `taste.md`, and the server merges root → parent → child taste when an agent reads a folder.

```md
# Taste: Launch Videos

## What I like here
- Fast cuts, oversized type, clean transitions
- Ends on a single logo, no credits crawl

## What I dislike
- Slow intros, stock music, generic gradients

## Keywords
launch, saas, kinetic, restraint
```

A short **why I like it** on each item matters more than a long description — many free models cannot see images, so your words are the fallback. Sidecar `item.json` files keep the metadata portable.

---

## `06` / The central story

```mermaid
flowchart LR
    A[Save a launch video] --> B[Write taste.md]
    B --> C[Agent calls get_taste_profile]
    C --> D[get_folder + get_item]
    D --> E[Agent creates something]
    E --> F[Result lands in Inbox]
    F --> G[You approve + mark it good]
```

1. Create `Launch Videos / SaaS` and write its `taste.md`.
2. Upload a video, or paste a YouTube / X / Pinterest link — it downloads locally and waits in your Inbox as agent work.
3. Approve it and add one line about why it works.
4. Tell your agent: *"Use my launch video references and make a new launch video for my app."*
5. Watch the Activity feed as the agent reads the profile, the folder and the item.
6. Approve anything it saves back; mark the outcome good in usage history.

---

## `07` / Features

| | |
| :--- | :--- |
| **Dashboard** | Library grid, folder tree, breadcrumbs, live Activity feed, command palette (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd>), <kbd>/</kbd> search, Inbox <kbd>A</kbd>/<kbd>D</kbd>/<kbd>J</kbd>/<kbd>K</kbd> |
| **Upload & links** | Drag-and-drop multi-file upload, per-file analysis, link downloads with pixel progress. YouTube uses a pure-JS extractor and muxes AAC sound; X/Pinterest use page metadata; direct media URLs stream down |
| **Item detail** | Video player with key-frame strip and scene timeline, image zoom, safe Markdown notes, dominant colours, usage history, "Copy agent prompt" |
| **Taste editor** | Autosaving `taste.md` with live preview and inherited-taste chain |
| **Moodboards** | Board canvas with drag-in references, per-item notes and agent prompts |
| **Backup & recovery** | One-click zip, restore, rescan, trash, folder/board export — all in Settings |
| **Motion** | ASCII hero, mascot idle/hop, staggered cards, shared-element transitions — all respect `prefers-reduced-motion` and the in-app toggle |

---

## `08` / MCP tools

| Tool | Purpose |
| :--- | :--- |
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

**Resources:** `inspiring://taste`, `inspiring://folder/{path}/taste`, `inspiring://moodboard/{id}` &nbsp;·&nbsp; **Prompt:** `use_my_taste`

**Transport:** stateless Streamable HTTP at `/mcp` plus a stdio bridge. One background server serves many agents; lists are paginated (default 20, max 100). Agent saves land in the Inbox (auto-approve off by default), edits are marked agent-written, folders can be proposed, and there are no rename/delete tools. Errors suggest the next step.

---

## `09` / Configuration

| Setting | Default | Notes |
| :--- | :--- | :--- |
| Library location | `~/InspiringAgent` | Pick a folder in onboarding or Settings; remembered across restarts. Override with `INSPIRING_AGENT_HOME` or `--home` |
| Port | `4747` | Fixed. A busy port produces a clear error — never silently changed |
| Upload limit | 2048 MB | Editable in Settings |
| Auto-approve agent saves | off | Editable in Settings, with a folder picker |
| Link downloads | on | Toggle in Settings |
| Hide agent badge | off | Toggle in Settings |
| Theme / reduced motion | dark / off | Editable in Settings |

---

## `10` / Privacy & security

Everything stays on your machine. The server binds to `127.0.0.1` only, validates Host/Origin headers against DNS rebinding, confines every file path to the library, sanitises names, blocks executables, and sends no telemetry. The only outbound requests are the link downloads you trigger and the optional update check.

**Link downloads** are for personal reference use only — respect platform terms and copyright. If a site changes, update the downloader in Settings or upload the file directly.

---

## `11` / Troubleshooting

<details>
<summary><b>Port 4747 is busy</b></summary>

Stop the other process (`netstat -ano | findstr :4747` on Windows, `lsof -i :4747` on macOS/Linux). The port is deliberately fixed so agents always know where to connect.

</details>

<details>
<summary><b>An agent can't connect</b></summary>

Run `opencode mcp list` (or your client's equivalent) and confirm `http://127.0.0.1:4747/mcp`. Check that the server is running. Prefer the local stdio entry so the CLI starts it for you.

</details>

<details>
<summary><b>A download failed or a video has no sound</b></summary>

Update the downloader in Settings and retry. Direct media URLs and Pinterest/X metadata usually work even when the downloader cannot be fetched. Re-paste a YouTube link — newer downloads combine separate video and audio streams into one AAC-sound file.

</details>

<details>
<summary><b>The index looks wrong</b></summary>

Settings → **Rescan library** rebuilds `index.db` from files and sidecars. Files are never changed.

</details>

---

## `12` / Contributing & roadmap

Issues and pull requests are welcome. Next up: semantic search, optional bring-your-own-model descriptions, palette and font libraries, and shareable taste packs.

## `13` / License

MIT — see [LICENSE](LICENSE).
