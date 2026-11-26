# PRD: Inspiring Agent MCP

> A local "taste library" for AI agents. You collect references (videos, images, links, notes). Your agent pulls them as inspiration so its output has your taste, not generic taste.

**Version:** 1.0 (final)  
**Owner:** (your name) | **License:** MIT | **Distribution:** GitHub (open source) + npm  
**Primary build tool:** OpenCode with free models, in 3 sessions (see section 14)

---

## 0. How to use this document

This PRD is written for two readers: the owner (plain language) and a coding agent in OpenCode (precise rules). Section 14 splits the build into 3 sessions with copy-paste starter prompts. The agent must follow sections 5 to 12 as the source of truth. If anything conflicts, section 3 (Decisions) wins.

**Things the agent must verify instead of assuming** (these were not confirmed while writing this PRD):
1. The npm package name `inspiring-agent-mcp` is available (`npm view inspiring-agent-mcp`). If taken, use `@<your-npm-username>/inspiring-agent-mcp`.
2. The exact OpenCode MCP config format (check the current OpenCode docs; do not guess).
3. The current API of `@modelcontextprotocol/sdk` (read its README before coding).
4. That port 4747 is free on the machine; if busy, show a clear error (do not silently switch ports).

---

## 1. Problem and vision

AI agents generate generic output because they have no taste of their own. A person can show an agent a reference ("make it like this launch video"), but today that means pasting links and files every time, and the agent forgets.

**Vision:** one local place where your references live, organised the way you think, with notes on *why* you like them. Any agent connects through MCP and instantly knows your taste and can fetch the right references for the job.

**Example:** You save a launch video from X into `Launch Videos / SaaS`. You write "why I like it: fast cuts, huge type, ends on a single logo". Later you tell your agent "make a launch video for my app, use my launch video references". The agent calls the MCP server, reads the folder's `taste.md`, gets the video's key frames and notes, and builds something in that style.

## 2. Goals and non-goals

**Goals (v1)**
- Local-only, private, no accounts, no telemetry.
- Fixed dashboard address: `http://localhost:4747`.
- User-defined categories and subcategories (unlimited depth, 4 levels recommended in the UI).
- A `taste.md` in every folder, editable in the dashboard.
- Upload images, videos, GIFs, PDFs, text notes. Paste a link (X/Twitter, YouTube) to download a video.
- Automatic, no-AI analysis: video key frames, scene cuts, duration, colors; image colors and size.
- Agent can read, search, and save (saves go to an Inbox for approval).
- Moodboards, usage history, ratings, tags, one-click backup/restore.
- A dashboard that looks premium, with real motion design.
- Published on npm; runs with one command; polished GitHub README.

**Non-goals (v1)**
- No AI-written descriptions built in (the connected agent can write them; see 8.5).
- No semantic/embedding search.
- No cloud sync, accounts, or multi-user.
- No font/palette libraries or audio-specific features.

## 3. Decisions (locked)

| Topic | Decision |
|---|---|
| Name | Inspiring Agent MCP |
| npm package | `inspiring-agent-mcp` (verify; fallback scoped name) |
| CLI command | `inspiring-agent` (run with `npx inspiring-agent-mcp`) |
| Language | TypeScript on Node.js 20+ |
| Dependencies | Allowed. Prefer small, well-known, maintained ones |
| Address | `http://127.0.0.1:4747` (also reachable as `localhost:4747`) |
| MCP transport | **Streamable HTTP at `http://localhost:4747/mcp`** plus a **stdio bridge** (`npx inspiring-agent-mcp --stdio`) for agents that only support stdio |
| Server model | One background server owns the library. Multiple agents can connect at once. The stdio bridge starts the server if it is not running, otherwise just connects to it |
| Storage | Plain files on disk + SQLite index (see section 6) |
| Auto-descriptions | None built in. User writes a short description; the agent may also write one |
| Agent saves | Go to **Inbox** until the user approves |
| Privacy | Everything stays on the machine. No telemetry |

**Why one server instead of one per agent:** if every agent started its own copy, they would fight over port 4747 and over the database. One server with many connections avoids that.

## 4. Users

- **Primary:** a creator/developer using free/open models in OpenCode (or similar) who wants better visual output.
- **Secondary:** anyone using Claude Code, Cursor, Cline, etc. through MCP.

---

## 5. Tech stack

**Backend:** Node.js 20+, TypeScript, Fastify (HTTP + uploads), `@modelcontextprotocol/sdk`, `better-sqlite3` (index + full-text search), `zod` (validation), `sharp` (thumbnails, colors), `ffmpeg-static` + `ffprobe-static` (video analysis, nothing for the user to install), `chokidar` (optional: notice files changed outside the app), `archiver` + `unzipper` (backup/restore), `pino` (logs).  
**Link download:** `yt-dlp` binary, downloaded on first use into the app data folder (not bundled in the npm package). Wrapped in one module so it can be swapped.  
**Dashboard:** React + Vite + TypeScript, Tailwind CSS, Framer Motion (motion), Radix UI primitives (accessible dialogs, menus), TanStack Query, Zustand (small state), Lucide icons. Live updates via Server-Sent Events (SSE).  
**Tests:** Vitest (unit + integration), Playwright (a few end-to-end dashboard checks).  
**Tooling:** ESLint, Prettier, GitHub Actions (build + test), `changesets` or manual versioning.

Repo layout:
```
inspiring-agent-mcp/
  src/
    server/        # Fastify app, routes, SSE
    mcp/           # MCP tools, resources, prompts
    core/          # library logic (folders, items, moodboards)
    analysis/      # ffmpeg, sharp, colors
    ingest/        # upload, link download
    db/            # sqlite schema + migrations
    cli.ts         # entry point
  web/             # dashboard (React + Vite)
  assets/          # banner, logo, mascot (generated)
  docs/
  test/
  README.md  LICENSE  PRD.md  CHANGELOG.md
```

---

## 6. Storage design

Everything lives in one folder the user can open in Finder/Explorer:

Default: `~/InspiringAgent/` (override with `INSPIRING_AGENT_HOME` or `--home`).

```
~/InspiringAgent/
  library/
    Launch Videos/
      taste.md                 # created automatically
      SaaS/
        taste.md
        vercel-launch.mp4
        vercel-launch.mp4.analysis/
          thumb.jpg
          frames/frame-001.jpg ...
          contact-sheet.jpg    # all key frames in one grid image
          analysis.json
  inbox/                       # agent-saved items waiting for approval
  moodboards.json              # or in DB
  index.db                     # SQLite: fast search + metadata
  backups/
  tools/                       # yt-dlp lives here
```

Rules:
- **Folders on disk mirror categories.** Creating a category in the UI creates a real folder with a `taste.md`.
- **The database is a rebuildable index.** If `index.db` is deleted, a "Rescan library" action rebuilds it from the files plus a small sidecar `item.json` next to each file (title, note, tags, rating).
- Sidecar `item.json` per item makes the library portable and survives git/backup.
- File names are slugified; collisions get a numeric suffix. Never overwrite silently.

### 6.1 Data model (SQLite)

- `folders`: id, parent_id, name, slug, path, sort_order, created_at
- `items`: id, folder_id, type (`video|image|gif|pdf|note|link`), title, description, why_i_like, tags (JSON), rating (1-5), source_url, file_path, status (`approved|inbox`), created_by (`user|agent`), agent_name, size_bytes, width, height, duration_sec, dominant_colors (JSON), created_at, updated_at
- `item_frames`: id, item_id, index, timestamp_sec, file_path, is_scene_cut
- `moodboards`: id, name, description, created_at
- `moodboard_items`: moodboard_id, item_id, note, sort_order
- `usage_log`: id, item_id, agent_name, purpose, outcome (`unknown|good|bad`), created_at
- `items_fts`: full-text index over title, description, why_i_like, tags, folder path, source text

---

## 7. `taste.md` behaviour

- Created automatically in every folder (root included) from a template:
```md
# Taste: {{folder name}}

## What I like here
-

## What I dislike
-

## Rules for the agent
-

## Keywords
```
- Edited in the dashboard with a clean Markdown editor (live preview, autosave, "last saved" indicator).
- **Inheritance:** when an agent asks for a folder, the server returns the combined taste of the whole path (root, parent, child), clearly labelled, so the agent gets general taste plus specific taste.
- The root `taste.md` is the global taste profile.

---

## 8. Features

### 8.1 Folders (categories/subcategories)
Create, rename, move (drag and drop), delete (confirm; moving to a `.trash` folder, not hard delete), reorder, set an emoji/colour. Breadcrumbs. Item counts.

### 8.2 Upload and ingest
- Drag and drop many files at once, with per-file progress.
- Supported: jpg, png, webp, gif, avif, mp4, mov, webm, mkv, pdf, md/txt (as notes). Block executables.
- Size limit default 2 GB per file (configurable).
- On upload the user can add: title, short description, "why I like it", tags, rating. All optional, but the UI gently nudges for a short description.
- Analysis runs in the background; the card shows a "analysing" shimmer, then updates live.

### 8.3 Automatic analysis (no AI model)
- **Video:** duration, resolution, fps; poster thumbnail; scene-cut detection with ffmpeg (`select='gt(scene,0.3)'`); extract up to 12 key frames (scene cuts first, then evenly spaced to fill); build a **contact sheet** (one grid image, timestamps printed) so a vision-capable agent can see the whole video in one image; dominant colors.
- **Image/GIF:** size, thumbnail, dominant colors (5), aspect ratio. GIFs also get first frame.
- **PDF:** first page thumbnail + page count (best effort).
- Results stored in DB and `analysis.json`. Failures never block the upload; the item is saved with a "analysis failed, retry" button.

### 8.4 Paste a link
- Paste an X/Twitter or YouTube URL, the server downloads the video via yt-dlp, stores it with `source_url`, then runs analysis.
- Clear errors (private video, removed, rate limit). Always offer "upload the file instead".
- Note for README: for personal reference use only; users are responsible for respecting platform terms and copyright.
- Risk: sites change often, so yt-dlp can break. Provide an "Update downloader" button.

### 8.5 Descriptions
- A short description field is encouraged on every item.
- The agent can write one too: `update_item` accepts `description`, and the item is marked "agent-written" until the user edits or confirms it.
- Many free models cannot view images or video. The contact sheet plus text notes are the fallback.

### 8.6 Agent saves and Inbox
- `save_item` from an agent creates the item with `status=inbox`, `created_by=agent`, and the agent's name.
- Dashboard shows an Inbox badge; the user can approve (choose folder), edit, or delete. Bulk actions.
- Setting: "Auto-approve agent saves into a chosen folder" (default off).

### 8.7 Moodboards
Group items for a project. The agent can fetch a whole moodboard in one call. Drag items in from the library.

### 8.8 Usage history and feedback
- Every time an agent fetches an item, the server logs it (agent name, optional purpose).
- Agent can call `log_usage` ("used for: launch video for App X").
- User can mark outcome good/bad. Item pages show "used 5 times, 4 good".

### 8.9 Search
Full-text across title, description, notes, tags, folder names. Filters: type, folder, tag, rating, color, created by (user/agent), status. Sort by newest, rating, most used.

### 8.10 Backup and restore
One click: zip the whole library (files + sidecars + db) into `backups/`. Restore from zip with a confirm step. Export a single folder or moodboard as zip too.

### 8.11 Settings
Port is fixed, shown read-only. Editable: library location (with move helper), upload limit, auto-approve, theme (dark default, light optional), reduced motion toggle, downloader update.

---

## 9. MCP interface

**Endpoint:** `http://localhost:4747/mcp` (Streamable HTTP). Stdio bridge: `npx inspiring-agent-mcp --stdio`.

Design rules for tools: small, clearly named, every description written for an agent ("when to call this"), outputs are compact JSON plus readable text. Every list call is paginated (`limit` default 20, max 100). Errors are actionable ("Folder 'Launch' not found. Did you mean: 'Launch Videos'?").

### Tools
| Tool | Purpose |
|---|---|
| `get_taste_profile` | Returns root `taste.md` + library overview (folder tree with counts). **Agents should call this first.** |
| `list_folders` | Folder tree (optionally from a path, with depth). |
| `get_folder` | Folder details + inherited `taste.md` (root to this folder) + item summaries. |
| `list_items` | Items in a folder (filters: type, tag, rating, status). |
| `search_items` | Full-text + filters. |
| `get_item` | Full details: metadata, notes, tags, colors, **absolute file path**, key frame paths, contact sheet path, scene timestamps, usage stats. |
| `get_item_image` | Returns the thumbnail/contact sheet/a frame as an MCP image content block (for vision-capable models). |
| `get_moodboard` | Whole moodboard with item details. |
| `list_moodboards` | Names and counts. |
| `get_random_inspiration` | N random approved items (optionally from a folder or tag) to break out of ruts. |
| `save_item` | Save a new item (file path or text note or URL) into the Inbox. |
| `update_item` | Edit description/tags/why_i_like (agent edits are marked). |
| `log_usage` | Record what the item was used for. |
| `create_folder` | Agents may propose a folder (created, marked "agent-created"). No rename/delete tools for agents. |

### Resources
- `inspiring://taste` (root taste.md)
- `inspiring://folder/{path}/taste`
- `inspiring://moodboard/{id}`

### Prompts (MCP prompts, optional but nice)
- `use_my_taste`: "Before creating anything visual, read my taste profile and the relevant folder, then explain which references you will use and why."

### Agent usage guide
The server returns short `instructions` in the MCP handshake: "Call get_taste_profile first. Then get_folder for the relevant category. Use get_item for details. Log usage when you use a reference. Save good outputs with save_item."

---

## 10. Dashboard (UI/UX)

### 10.1 Look and feel
Inspired by the references you shared: a dark, terminal-meets-pixel-art mood. Dotted/ASCII dither imagery, monospace accents, one warm accent colour, a small friendly pixel mascot. Premium, calm, a little playful. **Do not copy any existing brand's mascot or artwork; use the original mascot made from the prompts in section 11.**

**Design tokens**
- Background `#0B0B0C`, surface `#141414`, raised `#1B1B1C`, border `#262626`
- Text `#EDEDED`, muted `#8A8A8A`
- Accent (coral/orange) `#E8805F`; secondary accent (blue, used sparingly) `#3E6FB0`
- Success `#5FBF8F`, danger `#E5604D`
- Fonts: **Geist Mono** or **JetBrains Mono** for headings/labels/numbers; **Inter** for body. Radius 14px on cards, 10px on controls.
- Optional light theme later; dark is the default and the hero.

### 10.2 Screens
1. **Home / Library:** left sidebar folder tree (collapsible, drag to reorder), main grid of cards (masonry for images, 16:9 for video), top bar with search (`/` to focus), filters, upload button, Inbox badge.
2. **Folder view:** breadcrumbs, `taste.md` panel (collapsible side editor), items grid, subfolder tiles.
3. **Item detail (side sheet or page):** large preview (video player with key frames strip underneath; click a frame to jump), description, why I like it, tags, rating, source link, colors, scene markers on a timeline, usage history, "copy agent prompt" button.
4. **Inbox:** agent saves in a review queue: approve, edit, move, delete; keyboard shortcuts (A approve, D delete, J/K next/prev).
5. **Moodboards:** board canvas with drag-in items and notes.
6. **Activity (live):** real-time feed "Agent *opencode* read Launch Videos / SaaS", "saved 'Hero shot' to Inbox". Pulses on new events.
7. **Settings and Backup.**
8. **First-run onboarding:** 3 steps: (1) name your first categories (suggested starter packs: Launch Videos, UI Screens, Motion, Photography, Branding), (2) upload your first reference, (3) copy the connect snippet for your agent (OpenCode, Claude Code, Cursor tabs; verify exact formats against current docs).

### 10.3 Motion design (must-have, with restraint)
Use Framer Motion. All motion respects `prefers-reduced-motion` and the in-app toggle.
- **ASCII/dither hero background** on Home header and empty states: slow-drifting dotted texture that gently reacts to the cursor (canvas or SVG; capped at 30 fps, paused when tab hidden).
- **Mascot** with idle animation (blink, headphone bob) in empty states, loading states, and onboarding; reacts (happy hop) when an agent saves something.
- **Cards:** staggered fade-up on load; hover lifts with soft glow in the accent colour; video cards play a muted preview scrubbed from key frames on hover.
- **Upload:** files "fall" into the grid as cards; analysing shimmer; key frames pop in one by one when analysis finishes.
- **Page transitions:** shared-element transition from card to detail view.
- **Folder tree:** springy expand/collapse; drop targets glow when dragging.
- **Live activity:** new events slide in with a small pulse dot in the sidebar.
- **Command palette** (`Cmd/Ctrl+K`) with smooth open/close.
- Performance budget: 60 fps on a mid-range laptop; no layout thrash; lazy-load thumbnails; virtualised lists for 5,000+ items.

### 10.4 Accessibility and quality
Keyboard navigable, visible focus rings, proper ARIA via Radix, contrast AA on text, responsive down to tablet width.

---

## 11. Brand assets and exact generation prompts

You generate these with an image tool (Midjourney, Ideogram, Flux, DALL-E, etc.). **Important:** AI image tools often misspell text. Generate the images **without text** where noted, then add the title text yourself in Figma/Canva using Geist Mono. All assets should share the palette in 10.1.

**Global style line (add to every prompt):**
> dark near-black background (#0B0B0C), dotted halftone and ASCII-character dither texture, monochrome grey dots with a single warm coral-orange accent (#E8805F), subtle blue accent (#3E6FB0), retro terminal meets pixel art, minimal, high contrast, clean, premium, no text, no watermark

### Asset list
| # | File | Size | Use |
|---|---|---|---|
| 1 | `assets/banner.png` | 1600x600 | README top banner |
| 2 | `assets/social-preview.png` | 1280x640 | GitHub repo social preview |
| 3 | `assets/mascot.png` (+ `mascot.svg` if possible) | 1024x1024, transparent | Mascot |
| 4 | `assets/logo-mark.svg` / `logo.png` | 512x512 | npm, favicon, app |
| 5 | `assets/hero-ascii.png` | 2400x1200 | Dashboard hero background |
| 6 | `assets/empty-library.png` | 1200x800 | Empty state |
| 7 | `assets/empty-inbox.png` | 1200x800 | Empty inbox |
| 8 | `assets/og-dashboard.png` | 1920x1080 | Dashboard screenshot frame (made later from real UI) |

**Prompt 1: README banner (no text)**
> Wide cinematic banner, 1600x600. A dark cozy room rendered entirely in dotted halftone and ASCII characters (shelves of tiny framed pictures and film reels, a disco ball, a window, a sofa silhouette) fading into darkness at the edges. In the centre-bottom sits a small cute original pixel-art creature with a rounded body, little legs, closed happy eyes and large headphones, in warm coral-orange with blue headphones. Thin glowing coral line particles flow from the shelves of references toward the creature, symbolising inspiration being collected. Large empty dark area on the left third for a title. [Global style line]

**Prompt 2: Social preview (no text)**
> Same scene as the banner, recomposed for 1280x640 with the creature on the right, a stream of small floating thumbnail frames (video frames, photos) made of dotted halftone drifting toward it, empty dark space on the left for text. [Global style line]

**Prompt 3: Mascot (transparent background)**
> Original pixel-art mascot character, front view, 64x64 pixel grid upscaled crisply, a small rounded coral-orange creature with four stubby legs, tiny arms, closed content eyes, wearing blue over-ear headphones, soft pixel shading, centered, plain transparent background, no text. Also generate a sprite sheet variant: idle, blink, happy hop, sleeping, surprised (5 frames in one row, same size).

**Prompt 4: Logo mark**
> Minimal logo mark, a pixel-art square frame made of dots containing a small coral spark or four-point star, symbolising inspiration, flat vector look, works at 16px and 512px, coral on near-black, no text.

**Prompt 5: Dashboard hero background**
> Abstract wide ASCII-art landscape made of characters like dots, hexagons, triangles, slashes and hash marks in grey, forming a loose cluster of film frames and photographs floating in space, denser on the left fading to empty on the right, near-black background, very low contrast so UI can sit on top, seamless horizontal edges. [Global style line]

**Prompt 6: Empty library**
> The pixel mascot sitting beside an empty open box with a few dotted halftone picture frames floating above it, gentle sparkles, lots of negative space. [Global style line]

**Prompt 7: Empty inbox**
> The pixel mascot wearing its headphones, napping beside a tiny mailbox, small "zzz" shapes made of dots, calm mood, negative space. [Global style line]

**Prompt 8 (optional): Animated demo**
> Record a 10 to 15 second screen capture of the real dashboard: drag a video in, frames appear, type a prompt in OpenCode, the activity feed lights up. Convert to GIF/MP4 for the README.

**Banner text (add yourself):** title `INSPIRING AGENT MCP` in Geist Mono bold, tagline: *"Give your AI agent taste."*

---

## 12. README requirements (GitHub)

Order of sections:
1. Banner image, title, tagline, badges (npm version, license, build, stars)
2. 10-second demo GIF
3. What it is (3 sentences) and a "why" paragraph
4. **Quick start** (3 commands max):
   ```bash
   npx inspiring-agent-mcp
   # open http://localhost:4747
   ```
5. Connect your agent (tabs/sections for OpenCode, Claude Code, Cursor, generic stdio). *Verify each config format against current docs before writing.*
6. How to organise (folders, `taste.md`, tips for writing good "why I like it" notes)
7. Example workflow ("make a launch video from my references")
8. Features list with screenshots
9. MCP tools reference (table from section 9)
10. Configuration (env vars, library location, limits)
11. Privacy and security statement
12. Link download note and legal disclaimer
13. FAQ and troubleshooting (port busy, ffmpeg issue, downloader broken)
14. Contributing, roadmap (AI descriptions, semantic search, palettes/fonts), license

---

## 13. Non-functional requirements

**Security**
- Bind to `127.0.0.1` only. Never `0.0.0.0`.
- Validate `Origin`/`Host` headers on HTTP and MCP routes to block DNS-rebinding and other websites calling the local server.
- Prevent path traversal on every file operation (resolve and confirm the path is inside the library).
- Sanitise file names, limit upload types and sizes, never execute uploaded files.
- Render Markdown safely (no raw script injection).
- No telemetry. No network calls except link downloads and the optional downloader update, both user-triggered.

**Performance:** dashboard first paint under 1.5 s with 1,000 items; search under 100 ms; analysis of a 1-minute 1080p video under 30 s on a normal laptop; thumbnails generated once and cached.

**Reliability:** analysis in a job queue with retries; crash-safe writes (write temp file, then rename); migrations versioned; "Rescan library" can always rebuild the index.

**Compatibility:** macOS, Windows, Linux; Node 20+. Test on all three in CI where possible.

**Code quality ("amazing"):** strict TypeScript, no `any` without a comment, small modules, every public function typed, clear errors, JSDoc on exported core functions, 80%+ coverage on `core/` and `mcp/`, lint and tests must pass before each session ends.

---

## 14. Build plan: 3 OpenCode sessions

**Rules for every session:** read this PRD first; work in small steps; run lint + tests before finishing; commit often with clear messages; at the end write `docs/SESSION_N_HANDOFF.md` (what is done, what is not, how to run it, known issues) so the next session starts clean. Do not start the next session's work early. If something in the PRD is unclear or looks wrong, stop and ask instead of guessing.

### Session 1: Foundation, library core, MCP server, analysis pipeline (backend only)
**Goal:** a working server that an agent can use through MCP, with no dashboard yet.

Tasks
1. Scaffold repo (TypeScript, ESLint, Prettier, Vitest, `package.json` with `bin`, MIT license, `.gitignore`, CI workflow).
2. Config: home folder, port 4747 (fail clearly if busy), env vars, logging.
3. SQLite schema, migrations, FTS index.
4. Core library: folders (create, rename, move, trash), items, tags, ratings, `taste.md` auto-creation and inheritance, sidecar `item.json`, rescan.
5. Ingest: upload endpoint (multipart), type checks, size limits, safe paths.
6. Analysis pipeline with job queue: images (sharp thumbnails + colors), videos (ffprobe, scene detection, key frames, contact sheet), GIFs, PDFs best effort.
7. REST API for the dashboard (folders, items, upload, search, taste.md, inbox, moodboards, usage, backup) + SSE event stream.
8. MCP server: all tools in section 9, resources, handshake instructions, Streamable HTTP at `/mcp`, stdio bridge with "start server if not running".
9. Security: localhost bind, Origin/Host checks, path traversal tests.
10. Tests: unit tests for core, integration tests that start the server and call every MCP tool with the MCP SDK client; a sample fixture video and image.

Done when
- `npx tsx src/cli.ts` starts on 4747, and a test MCP client can: get the taste profile, create a folder, upload a sample video, see key frames and contact sheet, search it, save an item as an agent (lands in Inbox), approve it via REST.
- All tests pass; handoff doc written.

**Starter prompt for Session 1 (paste into OpenCode):**
```
You are building "Inspiring Agent MCP". Read PRD.md fully before writing code. Do ONLY Session 1 from section 14 (backend, MCP server, analysis pipeline, tests). Do not build the dashboard yet.
First: list the items under "Things the agent must verify" in section 0 and verify each (check npm name, MCP SDK README, port). Then show me a short plan (max 15 lines) and begin.
Work in small steps, run tests after each major piece, commit often. If anything in the PRD is ambiguous, ask me before guessing. At the end write docs/SESSION_1_HANDOFF.md.
```

### Session 2: The dashboard (UI and motion)
**Goal:** the full dashboard, wired to the Session 1 API, looking and feeling premium.

Tasks
1. Vite + React + Tailwind setup in `web/`; build output served by the Fastify server at `/`; dev proxy for development.
2. Design system: tokens from 10.1, fonts, base components (Button, Card, Dialog, Sheet, Tabs, Tooltip, Toast, Command palette) on Radix.
3. App shell: sidebar folder tree (create/rename/move/drag reorder), top bar, search with `/`, Inbox badge.
4. Library and folder views: grid, masonry, filters, sort, virtualised lists, breadcrumbs.
5. Upload: drag-and-drop, multi-file, progress, analysing shimmer, live updates via SSE.
6. Item detail: video player, key frames strip, scene timeline, metadata editing, rating, tags, colors, usage history, "copy agent prompt".
7. `taste.md` editor panel with autosave and preview.
8. Inbox review screen with keyboard shortcuts; Moodboards screen; Activity live feed; Settings; Backup/restore UI.
9. First-run onboarding with starter category packs and agent connect snippets.
10. Motion design from 10.3 (ASCII hero, mascot animations, card hover, shared-element transitions, drop targets), reduced-motion support. Use placeholder assets until real ones are dropped into `assets/` (the code must load them from one config so swapping is trivial).
11. Playwright tests for: onboarding, create folder, upload, edit taste.md, approve inbox item.

Done when
- A person can do the whole flow in the browser without touching the terminal; Lighthouse accessibility 90+; no console errors; motion is smooth and can be disabled; handoff doc written.

**Starter prompt for Session 2:**
```
Continue "Inspiring Agent MCP". Read PRD.md and docs/SESSION_1_HANDOFF.md. Do ONLY Session 2 from section 14: the dashboard in web/, wired to the existing API. Follow sections 10.1 to 10.4 exactly for design tokens, screens and motion.
Use the "frontend-design" skill or equivalent care: no generic template look. Show me a plan with the component list first, then build screen by screen, taking and checking screenshots of each screen in a browser. Assets are placeholders for now (load all brand images via one config file). Write docs/SESSION_2_HANDOFF.md at the end.
```

### Session 3: Link download, polish, packaging, README, release
**Goal:** a release-ready, published-ready project.

Tasks
1. Link download (yt-dlp on first use, progress via SSE, clear errors, update button, fallback message).
2. Backup/restore hardening, rescan, trash restore, settings polish, auto-approve option.
3. Drop in the real generated assets (section 11), update banner/logo/favicon/mascot sprite usage.
4. Packaging: `npm pack` check, `files` whitelist, `bin` entries (`inspiring-agent`), build step bundles `web/dist` into the package, postinstall does nothing heavy, version 1.0.0, `engines`, `repository`, `keywords`, `funding` optional.
5. Cross-platform check (paths, ffmpeg binaries, Windows file locking) and CI matrix (Linux, macOS, Windows).
6. Performance pass (5,000 item stress test), accessibility pass, security pass (review against section 13).
7. README per section 12 with real screenshots and the demo GIF; `docs/` (agent guide, writing great taste.md, troubleshooting); `CONTRIBUTING.md`, `SECURITY.md`, issue templates, `CHANGELOG.md`.
8. Final end-to-end test: fresh machine simulation: `npx` the packed tarball, onboard, connect OpenCode, run the "launch video" example workflow.
9. Release checklist doc: `npm login`, `npm publish --access public`, GitHub release, tag, set social preview image.

Done when
- `npm pack` tarball installs and runs on a clean folder; all CI green; README complete; `docs/RELEASE_CHECKLIST.md` ready for you to follow.

**Starter prompt for Session 3:**
```
Finish "Inspiring Agent MCP". Read PRD.md and both handoff docs. Do ONLY Session 3 from section 14: link download, polish, real assets, packaging for npm, README, docs, release checklist. Do NOT run npm publish; prepare everything and give me the exact commands.
Be strict about quality: run the full test suite, a clean-install test of the packed tarball, and a final review of section 13 (security and performance). Report anything you could not verify.
```

### Between sessions (your job)
- After Session 1: test the MCP in OpenCode yourself. Check it feels right for the agent.
- During Session 2: generate the assets (section 11) so Session 3 can use them.
- After Session 3: publish to npm yourself, create the GitHub release.

---

## 15. Acceptance test (the "launch video" story)

1. Run `npx inspiring-agent-mcp`; dashboard opens at `http://localhost:4747`.
2. Create `Launch Videos / SaaS`; edit its `taste.md`.
3. Paste an X link (or upload a video); key frames and colors appear; add a short description and "why I like it".
4. Connect OpenCode. Prompt: "Use my launch video references and make a new launch video for my app."
5. The activity feed shows the agent reading the taste profile, the folder, and the item.
6. The agent saves its result; it appears in the Inbox; you approve it.
7. Usage history shows the reference was used, and you mark it good.

If all seven steps work smoothly, v1 is done.

## 16. Risks

| Risk | Mitigation |
|---|---|
| yt-dlp breaks when X/YouTube change | Isolated module, update button, manual upload always works |
| Free models cannot see images/video | Contact sheet + user descriptions + agent-written descriptions + `taste.md` |
| Port 4747 busy | Clear error with how to free it; no silent switching |
| Large videos slow analysis | Background queue, progress, retry |
| Different agents have different MCP config formats | Verify against docs; provide stdio and HTTP options |
| Copyright of downloaded media | Local personal use, README disclaimer |
| Scope creep | Section 2 non-goals; roadmap list for v2 |

## 17. Roadmap (after v1)
Optional AI auto-descriptions (bring your own model), semantic search, color-palette and font libraries, audio references, browser extension to save from X/YouTube in one click, shareable taste packs (export/import of folders), Windows/macOS tray app.
