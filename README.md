<div align="center">

<img src="web/public/assets/github-banner.png" alt="Inspiring Agent MCP — a local taste library for AI agents" width="100%">

# INSPIRING AGENT MCP

### Give your AI agent taste.

![license](https://img.shields.io/badge/license-MIT-3E6FB0)
![runtime](https://img.shields.io/badge/Node-20%2B-5FBF8F)
![tools](https://img.shields.io/badge/29-MCP%20tools-E8805F)
![privacy](https://img.shields.io/badge/local--first-8A8A8A)
![platforms](https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-3E6FB0)

**29 MCP tools · 3 resources · 1 prompt · HTTP + stdio · no telemetry**

</div>

---

> **Agents don't have taste. You do.**
>
> Inspiring Agent MCP gives your agent a durable memory of the references you love, the folders you put them in, and the reasons you care — so its work starts from *your* eye instead of everyone else's.

---

## The idea

| Without a taste library | With Inspiring Agent MCP |
| :--- | :--- |
| Paste the same links into every session | One local library, always available |
| Agents guess at your style | `taste.md` inherited root → parent → child |
| Free models can't see your references | Contact sheets, key frames and text notes |
| Sound is described with vague words | Measured sound reports and a sound map |
| Agent output is generic | Agent output starts from your references |
| Agent saves go nowhere you can review | Saves land in the Inbox for approval |

Everything lives in one folder you can open in Finder or Explorer. The SQLite file is only a rebuildable index — the files and `item.json` sidecars are the real library.

---

## At a glance

<div align="center">

```
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│  references  │   │   taste.md   │   │    agent     │
│ images/video │──▶│  inherited   │──▶│  reads first │
│ links/notes  │   │  root→child  │   │  then creates│
└──────────────┘   └──────────────┘   └──────────────┘
        ▲                                    │
        └────────── Inbox approval ◀──────────┘
```

</div>

| **29** | **17** | **3** | **1** | **0** |
| :---: | :---: | :---: | :---: | :---: |
| MCP tools | editing skills | MCP resources | starter prompt | accounts / telemetry |

---

## Quick start

```bash
npx inspiring-agent-mcp
# dashboard   → http://localhost:4747
# MCP endpoint → http://127.0.0.1:4747/mcp
```

The first run walks you through four steps: choose where the library lives, name your categories, add one reference, and copy your agent's connect snippet. Everything can be changed later in Settings.

![The library home](web/public/assets/screenshots/01-home.png)

---

## Connect your agent

<details open>
<summary><b>OpenCode 2.x — auto-starts the server</b></summary>

Add to `opencode.json` in the project root or `~/.config/opencode/`:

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

Check it with `opencode mcp list`. Running from this repository before publishing? Use `["node", "node_modules/tsx/dist/cli.mjs", "src/cli.ts", "--stdio"]` — on Windows, spawning `npx` directly can fail.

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

Prefer `127.0.0.1` over `localhost`: some systems resolve `localhost` to IPv6 first while the server binds IPv4 only.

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

The handshake tells the agent to call `get_taste_profile` first, then `get_folder`, then `get_item`, and to log usage when it uses a reference.

---

## How to organise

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

![Folder view with the taste editor](web/public/assets/screenshots/02-folder.png)

---

## Sound design, properly

Video analysis measures loudness, silences, estimated beat, sound-change moments and dominant colours with local media tools — no AI model and no cloud service. Results are cached as `audio.json` and a clickable `sound-map.jpg`.

- `get_item_audio` returns a short report by default. `detail: "full"` adds the beat grid and timeline.
- The plain-language **reuse plan** tells the agent how the reference *feels*: quiet open, pulse arriving, warmer middle, silence before the final line, quiet finish.
- `get_item_audio({ itemId, compareWith: "library/Drafts/my-draft.mp4" })` measures a draft against your reference and returns a fix list in plain words.
- Sound measurements cannot tell you what a person feels, so the Skill tab has a **feeling picker**. Choose calm, punchy, warm or mysterious; it becomes a skill the agent reads before editing.

BPM is always labelled an estimate. Older videos need **Retry analysis** to generate their sound report.

![Item detail with key frames and sound map](web/public/assets/screenshots/03-item.png)

---

## Skills and free assets

The **Skill** tab holds the craft guides your agent reads before it builds: style, motion and type, sound, texture and grade, quality checks, the full Editor agent, GSAP 3, Three.js and shader/VFX guides. You can also write your own skills — they are plain `.md` files in the library, so they are portable and included in backups.

`get_assets` finds free, licensed material without an account or API key:

| Kind | Source | What you get |
| :--- | :--- | :--- |
| `image` | Openverse | Creative-Commons images with licence and credit |
| `audio` | Openverse | Free music and sound effects with licence and credit |
| `font` | Bundled locally | Curated licensed fonts with mood tags and real files |
| `text` | Bundled locally | Tested copy patterns for titles, labels and endings |

The agent prefers these assets and tested blocks over drawing visuals in code — hand-drawn gradients and shapes rarely look good. When a licence asks for credit, the agent must include it.

![The Skill tab with editing guides](web/public/assets/screenshots/06-skill.png)

---

## In-app AI assistant

A sparkle button in the top bar opens a chat side panel that reads your library through the same core functions as the MCP tools. It is **opt-in**: nothing is sent when the app opens, and nothing leaves the machine until you send a message.

- **Settings → AI connection**: OpenAI-compatible or Anthropic Messages endpoint, model and key. The key is encrypted with your Windows account, masked in the UI, and excluded from backups.
- It sees folders, taste, metadata, sound reports, colours, contact sheets and key frames.
- Multiple-choice questions collect your intent before it drafts anything.
- Edits and tags appear as a preview with Apply / Discard. New notes land in the Inbox.
- It cannot delete, approve, rename folders, change settings or run programs.

The library works fully without AI; it is never required for uploads, search or MCP.

---

## The central story

1. Create `Launch Videos / SaaS` and write its `taste.md`.
2. Upload a video, or paste a YouTube / X / Pinterest link — it downloads locally and waits in your Inbox.
3. Approve it and add one line about why it works.
4. Tell your agent: *"Use my launch video references and make a new launch video for my app."*
5. Watch the Activity feed as the agent reads the profile, folder, sound report and items.
6. Approve anything it saves back; mark the outcome good in usage history.

![Inbox review queue](web/public/assets/screenshots/04-inbox.png)

---

## Features

| | |
| :--- | :--- |
| **Dashboard** | Library grid, folder tree, breadcrumbs, live Activity feed, command palette (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd>), <kbd>/</kbd> search, Inbox <kbd>A</kbd>/<kbd>D</kbd>/<kbd>J</kbd>/<kbd>K</kbd> |
| **Upload & links** | Drag-and-drop multi-file upload, per-file progress, local analysis, link downloads with pixel progress |
| **Item detail** | Video player with key-frame strip, scene timeline, sound map, image zoom, safe Markdown notes, colours, usage history |
| **Taste editor** | Autosaving `taste.md` with live preview and inherited-taste chain |
| **Skill tab** | Bundled guides, your own skills, a feeling picker and free asset search |
| **Moodboards** | Board canvas with drag-in references and per-item notes |
| **Backup & recovery** | One-click zip, restore, rescan, trash, folder/board export |
| **Motion** | ASCII hero, mascot idle/hop, staggered cards, shared-element transitions — all respect reduced motion |

![Moodboards](web/public/assets/screenshots/05-moodboards.png)

---

## MCP tools

**Read and discover**

| Tool | Purpose |
| :--- | :--- |
| `get_taste_profile` | Root taste + folder overview. **Call this first.** |
| `list_folders` | Folder tree, optionally from a path, with depth. |
| `get_folder` | Folder details + inherited taste + item summaries. |
| `list_items` | Items in a folder with filters and sorting. |
| `search_items` | Full-text search plus filters. |
| `get_item` | Full metadata, frames, contact sheet, absolute paths, usage stats. |
| `get_item_image` | Thumbnail / contact sheet / frame / sound map image block. |
| `get_item_audio` | Plain-language sound report, reuse plan and draft comparison. |
| `get_moodboard` | Whole board with item details. |
| `list_moodboards` | Board names and counts. |
| `get_random_inspiration` | N random approved references to break a rut. |

**Skills, assets and planning**

| Tool | Purpose |
| :--- | :--- |
| `list_skills` | Available editing guides, bundled and yours. |
| `get_skill` | Full text of one guide. |
| `get_edit_plan` | Plain-language edit plan, feeling question and hard rules. |
| `get_assets` | Free images, audio, fonts and copy patterns. |
| `get_audio_assets` | Free music and sound effects. |

**Write — all gated**

| Tool | Purpose |
| :--- | :--- |
| `save_item` | Save into the Inbox for approval. |
| `update_item` | Edit description / tags / why-I-like-it (marked agent-written). |
| `log_usage` | Record what a reference was used for. |
| `create_folder` | Propose a category. |

**Sound and motion:** `sound_ready`, `sound_make`, `sound_kit`, `sound_measure`, `sound_timeline`, `sound_profile`, `sound_critique`, `get_motion`, `check_my_edit`. The local earshot sound engine is optional and installs only on request; listening models are never downloaded automatically.

**Resources:** `inspiring://taste`, `inspiring://folder/{path}/taste`, `inspiring://moodboard/{id}` · **Prompt:** `use_my_taste`

**Transport:** stateless Streamable HTTP at `/mcp` plus a stdio bridge. One background server serves many agents; lists are paginated (default 20, max 100). Agent saves land in the Inbox (auto-approve off by default), edits are marked agent-written, folders can be proposed, and there are no rename/delete tools. Errors suggest the next step.

---

## Configuration

| Setting | Default | Notes |
| :--- | :--- | :--- |
| Library location | `~/InspiringAgent` | Pick a folder in onboarding or Settings. Override with `INSPIRING_AGENT_HOME` or `--home` |
| Port | `4747` | Fixed. A busy port produces a clear error — never silently changed |
| Upload limit | 2048 MB | Editable in Settings |
| Auto-approve agent saves | off | Editable in Settings, with a folder picker |
| Link downloads | on | Toggle in Settings |
| Hide agent badge | off | Toggle in Settings |
| Theme / reduced motion | dark / off | Editable in Settings |
| AI connection | off | Endpoint, model, encrypted key, image support and timeout |

---

## Privacy and security

Everything stays on your machine. The server binds to `127.0.0.1` only, validates Host/Origin headers against DNS rebinding, confines every file path to the library, sanitises names, blocks executables, and sends no telemetry. The only outbound requests are the link downloads you trigger, the optional update check, and the AI endpoint when you send a chat message.

**Link downloads** are for personal reference use only — respect platform terms and copyright. If a site changes, update the downloader in Settings or upload the file directly.

---

## Troubleshooting

<details>
<summary><b>Port 4747 is busy</b></summary>

Stop the other process (`netstat -ano | findstr :4747` on Windows, `lsof -i :4747` on macOS/Linux). The port is deliberately fixed so agents always know where to connect.

</details>

<details>
<summary><b>An agent can't connect</b></summary>

Run `opencode mcp list` and confirm `http://127.0.0.1:4747/mcp`. Check that the server is running. Prefer the local stdio entry so the CLI starts it for you.

</details>

<details>
<summary><b>A video has no sound report</b></summary>

Open the item and choose **Retry analysis**. Videos with no audio track get an honest "no audio track" report instead of an error.

</details>

<details>
<summary><b>A download failed</b></summary>

Update the downloader in Settings and retry. Direct media URLs and Pinterest/X metadata usually work even when the downloader cannot be fetched. Re-paste a YouTube link — newer downloads combine separate video and audio streams into one AAC-sound file.

</details>

<details>
<summary><b>The index looks wrong</b></summary>

Settings → **Rescan library** rebuilds `index.db` from files and sidecars. Files are never changed.

</details>

---

## Contributing and roadmap

Issues and pull requests are welcome. Keep changes small, run lint, typecheck and tests, and describe what you actually verified. Future work, deliberately not in v1: semantic search, bring-your-own-model descriptions, shareable taste packs, a browser extension and a tray app.

## License

MIT — see [LICENSE](LICENSE).
