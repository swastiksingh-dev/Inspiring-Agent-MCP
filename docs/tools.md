# MCP tools reference

The server advertises **29 tools**, **3 resources** and **1 prompt**. All tools work over both transports (Streamable HTTP at `http://127.0.0.1:4747/mcp` and the stdio bridge). Lists are paginated: `limit` defaults to 20 (max 100), `offset` defaults to 0. Errors are actionable text with a suggested next step, never a stack trace.

Example calls below show the **arguments object** passed to the tool.

> Two rules worth remembering:
>
> - `get_item`, `get_item_image` and `get_item_audio` **log usage** on success. A failed call does not.
> - `get_item` intentionally returns **absolute** file paths so agents can use local tools. Everywhere else, paths shown to agents are library-relative or absolute thumbnail URLs. Never invent a path — use only one returned by a tool.

---

## 1. Taste and structure

### `get_taste_profile`
**Call this FIRST, before any other tool.** Returns the root `taste.md`, the folder tree with item counts, and the cached `visualDna` (palette roles and edit rules).

- Parameters: none (`{}`)
- Example: `{}`

### `list_folders`
Browse the structure before `get_folder` or `list_items`.

- `parentPath` — string, default `""` (root)
- `depth` — integer 1–10, default 1
- Example: `{"parentPath": "Launch Videos", "depth": 2}`

### `get_folder`
One folder's **inherited taste chain** (root → parent → child, each labelled), item summaries and subfolders. Use after `get_taste_profile` when the task matches a category.

- `path` — string, required, e.g. `"Launch Videos/SaaS"` (forward slashes, no leading slash)
- Example: `{"path": "Launch Videos/SaaS"}`

---

## 2. Finding references

### `list_items`
Items in one folder with filters. Defaults to approved items only.

- `folderPath` — string, default `""`
- `type` — `"video" | "image" | "gif" | "pdf" | "note" | "link"`, optional
- `tag` — string, optional
- `minRating` — integer 1–5, optional
- `status` — `"approved" | "inbox"`, default `"approved"`
- `limit` — 1–100, default 20; `offset` — ≥0, default 0
- Example: `{"folderPath": "Launch Videos/SaaS", "type": "video", "minRating": 4, "limit": 20}`

### `search_items`
Full-text search over titles, descriptions, why-I-like notes, tags and folder names.

- `query` — string, required (min 1)
- `type`, `tag`, `folderPath`, `minRating` — optional, same as `list_items`
- `limit`, `offset` — as above
- Example: `{"query": "oversized typography", "type": "video", "limit": 10}`

### `get_random_inspiration`
N random approved references to break a rut. Bounded sampling — never loads the whole library.

- `count` — integer 1–20, default 5
- `folderPath` — string, optional
- `tag` — string, optional
- Example: `{"count": 5, "tag": "launch"}`

---

## 3. Inspecting a reference

### `get_item`
Full metadata, notes, absolute file path, key frames, contact sheet, sound map, and the measured `motionCurve`, `motionPeaks`, `colorRoles`, `cutGrid` and `visualDna` palette, plus usage stats. **Logs usage on success.**

- `itemId` — string, required
- Example: `{"itemId": "5617724b-930d-457a-9662-92a84c5f4a29"}`
- Output highlights: `frames[]` (with `reason`), `contactSheetPath`, `contactSheetInfo` (count, first/last, duration), `cutGrid`, `motionCurve`, `colorRoles`, `palette`, `visualDna`, `usage: { total, good, bad }`.

### `get_item_image`
**Vision-capable models only.** Returns a thumbnail, contact sheet, key frame or sound map as an image block, plus cached visual context notes. **Logs usage on success.** Non-vision models should use `get_item` text and `get_item_audio` instead.

- `itemId` — string, required
- `kind` — `"thumbnail" | "contactSheet" | "frame" | "soundMap"`, default `"thumbnail"`
- `frameIndex` — integer ≥0, optional (frame by index)
- `atSec` — number ≥0, optional (nearest key frame by time)
- `startSec` — number ≥0, optional (contact-sheet window start)
- `endSec` — number ≥0, optional (contact-sheet window end; must be > `startSec`)
- `limit` — integer 1–12, default 12 (max frames in a window)
- Examples:
  - Full storyboard: `{"itemId": "...", "kind": "contactSheet"}`
  - One moment: `{"itemId": "...", "kind": "frame", "atSec": 42}`
  - A window (composed from cached frames, **no re-analysis**): `{"itemId": "...", "kind": "contactSheet", "startSec": 30, "endSec": 60, "limit": 8}`
  - Waveform: `{"itemId": "...", "kind": "soundMap"}`
- Frames come from up to 12 equal time buckets (scene cut → sound change → checkpoint); near-blank and nearby duplicates are dropped and distant repeats (opening/end cards) are kept. The contact sheet is a ≤1600 px, four-column storyboard with `#NN m:ss.s CUT|BEAT|CHECK` labels, a header, a coverage timeline and a legend. If an image exceeds ~5 MB it is downscaled before being returned.

### `get_item_audio`
Plain-language sound report for a **video**. Use before commenting on music, pacing or sound design, after `get_item`. **Logs usage on success.**

- `itemId` — string, required
- `detail` — `"brief" | "full"`, default `"brief"`
- `compareWith` — optional library-relative path to a draft video; measures it and returns a `comparison`
- Examples:
  - `{"itemId": "...", "detail": "brief"}`
  - `{"itemId": "...", "compareWith": "library/My Project/draft.mp4"}`
- Brief output includes `summary`, `reusePlan`, `feel` (narration, sound-to-picture `rules`, `energyShape`), `warnings`, `peakMoments`, `soundMapPath`. `detail: "full"` adds codec, channels, sample rate, duration, mean/peak dB, silences, timeline, `estimatedBpm` and `character`. BPM is always labelled an estimate.
- Errors: non-video → `"Only uploaded videos have a sound report."`; no report → `"No sound report yet. Retry analysis for this item, then call again."`

### `get_moodboard`
Fetch a whole board with item details in one call.

- `moodboardId` — string, required
- Example: `{"moodboardId": "..."}`

### `list_moodboards`
Discover boards with item counts.

- Parameters: none
- Example: `{}`

---

## 4. Writing (gated)

Agent writes are deliberately limited. **There are no agent tools for rename, delete, approve, settings, backup, restore or rescan.**

### `save_item`
Save a good reference or output. **Items land in the Inbox for human approval by default** (auto-approve is OFF by default).

- `title` — string, required
- `kind` — `"filePath" | "textNote" | "url"`, required
- `description`, `whyILike` — strings, optional
- `tags` — string[], optional
- `rating` — integer 1–5, optional
- `filePath` — optional (must resolve **inside** the library home; copies the file)
- `text` — optional (for `textNote`; creates a `.md` item)
- `url` — optional (for `url`; X/Twitter and YouTube, downloaded on first use)
- `folderPath` — optional preferred folder (still Inbox unless auto-approve is on)
- Examples:
  - `{"title": "Launch V1", "kind": "filePath", "filePath": "library/My Project/draft.mp4", "whyILike": "quiet open, single logo end"}`
  - `{"title": "Idea", "kind": "textNote", "text": "Use oversized type over footage."}`

### `update_item`
Write a description, why-I-like note or tags for a reference that lacks them. **Marked `agentWritten: true` until the user confirms.** Cannot change file path, rating, status, folder or title.

- `itemId` — string, required
- `description`, `whyILike` — strings, optional
- `tags` — string[], optional
- Example: `{"itemId": "...", "description": "Fast cuts, oversized typography, single logo end."}`

### `log_usage`
Record what a reference was used for, so the user can see what inspired the output. Never overwrites a `good`/`bad` outcome.

- `itemId` — string, required
- `purpose` — string, required, e.g. `"launch video for App X"`
- Example: `{"itemId": "...", "purpose": "launch video for App X"}`

### `create_folder`
Propose a folder. Created immediately, marked agent-created, with an empty `taste.md` template. This is the only folder write an agent has.

- `parentPath` — string, default `""`
- `name` — string, required
- `emoji`, `color` — optional
- Example: `{"parentPath": "Launch Videos", "name": "Fintech", "emoji": "🎬"}`

---

## 5. Edit plan and craft guides

### `get_edit_plan`
A short, human-readable plan, hard quality rules and the cached `visualDna` palette/rules. **Show the plan to the user before building.** Call `get_item` on a reference for its per-item `motionCurve` and `cutGrid`.

- Parameters: none
- Example: `{}`
- Output includes `feelingQuestion` — **ask the user which feeling they want** (calm/prestigious, punchy/urgent, warm/human, mysterious). Measurements cannot tell you what a person feels.

### `list_skills`
List bundled craft guides and your own user guides (`.md` files in `<home>/skills/`). Call before `get_skill`.

- Parameters: none
- Example: `{}`

### `get_skill`
Read one guide in full. Names come from `list_skills`.

- `name` — string, required, e.g. `"edit-workflow"`, `"sound-design"`, `"earshot"`, `"real-sound"`, `"motion-recipes"`, `"gsap-3"`, `"three-js"`, `"shader-vfx"`, `"assets-and-rights"`
- Example: `{"name": "edit-workflow"}`
- Note: `three-js` (~87 KB) and `gsap-complete-skills` (~100 KB) are large; a full read can flood a small model's context.

### `get_motion`
Copy-ready transition/VFX recipes tied to sound events, from `skills/bundled/motion-recipes.md`. Use instead of inventing basic VFX.

- `event` — string, optional; omit for all. Available events are returned as `available`.
- Example: `{"event": "silence"}`

---

## 6. Free licensed assets

### `get_assets`
Find free assets **instead of drawing visuals in code**: Openverse images/audio, locally bundled OFL fonts, and tested copy patterns. Always credit when the licence asks.

- `kind` — `"image" | "audio" | "font" | "text"`, default `"image"`
- `query` — string, required (min 1)
- `license` — string, optional
- `limit` — integer 1–20, default 8
- Examples:
  - `{"kind": "image", "query": "brutalist architecture", "limit": 8}`
  - `{"kind": "font", "query": "mono"}`
  - `{"kind": "text", "query": "launch"}`
- Openverse results include licence, version, creator, source and a ready-made `attribution` string. Fonts and copy are bundled locally (no network call).

### `get_audio_assets`
Search Openverse for Creative-Commons music/SFX **only after** reading the reference with `get_item_audio`, and only when the user supplied no licensed audio.

- Same parameters as `get_assets`; the tool always searches audio.
- Example: `{"query": "cinematic whoosh", "license": "cc0"}`

---

## 7. Optional local sound engine

> **Human-only install rule.** The optional earshot engine lives in `<home>/tools/earshot-venv`. Nothing is installed or downloaded automatically, and **an agent must never install software**. A local operator must set `INSPIRING_AGENT_ALLOW_EARSHOT_INSTALL=1` in the *server's* environment and explicitly confirm from their own terminal, from the pinned commit `7a7f7c5c70d4a763a1eca4b3666af7c77e313f97`. `sound_ready({install: true})` only returns human-readable instructions — it never runs pip/git and never downloads listening models (~1.1 GB).

### `sound_ready`
Check sound-engine status before `sound_make` / `sound_kit`.

- `install` — boolean, default `false`. With `true`, returns install instructions and the authorization state — **still no install**.
- Examples: `{}`, `{"install": true}`
- `capabilityState` is one of `ready`, `venv_missing`, or `weights_missing_using_dsp_fallback`.

### `sound_make`
Create a sound effect locally from a plain-language request using public-domain recordings. **Never generate audio in code.**

- `request` — string, required
- `durationSec` — 0.1–30, optional
- `loudness` — −40 to −1, optional
- `seed` — integer ≥0, optional
- Example: `{"request": "soft camera shutter then a low rise", "durationSec": 2}`

### `sound_kit`
Render film-sound roles (flash, impact, riser, whoosh, logo hit) with levels and cut positions measured from professional launch films.

- `preset` — `"launch" | "calm" | "crisp" | "minimal"`, default `"launch"`
- Example: `{"preset": "launch"}`

### `sound_measure`
Measure loudness, true peak, tempo and key of a library sound file with **no AI model**. Use before mixing and after rendering.

- `filePath` — string, required (library-relative)
- Example: `{"filePath": "library/My Project/sfx/riser.wav"}`

### `sound_timeline`
Measured sound events, beat grid and sound/picture cut sync for a library video. **Requires the optional listening models**; without them a deterministic DSP fallback is used.

- `filePath` — string, required
- Example: `{"filePath": "library/My Project/draft.mp4"}`

### `sound_profile`
Build a sound profile from reference films you supply, so critiques match your taste. **Requires the optional listening models** (DSP fallback otherwise).

- `files` — string[], required (min 1)
- `outPath` — string, required
- Example: `{"files": ["library/Refs/a.mp4", "library/Refs/b.mp4"], "outPath": "library/My Project/sound-profile.json"}`

### `sound_critique`
Timestamped fixes for a soundtrack, scored against a profile — preferably one made from your own references. **Requires the optional listening models** (DSP fallback otherwise).

- `filePath` — string, required
- `profilePath` — string, optional
- Example: `{"filePath": "library/My Project/draft.mp4", "profilePath": "library/My Project/sound-profile.json"}`

### `check_my_edit`
**Final gate — call before rendering and do not render until it passes.** Compares a draft with a reference using the local analyser (no AI model). Returns a **fit scorecard** plus a plain-language verdict.

- `itemId` — string, required (the reference)
- `compareWith` — string, required (library-relative path to the draft)
- Example: `{"itemId": "5617724b-...", "compareWith": "library/My Project/draft.mp4"}`
- Output includes:
  - `scorecard: { score, passed, blockers, warnings, passedChecks }`
  - `score`, `passed` / `pass`, `blockers`, `warnings`, `passedChecks`
  - `cutGrid` — measured cut points (BPM estimated)
  - `motionCurve`, `visualDna`, `palette`, `colorRoles`
  - `fixes` — the blockers to address; `verdict` — plain pass/fail sentence
- **`passed` means `blockers` is empty.** Informational notes such as "no large difference found" belong in `passedChecks` or `warnings`, never blockers. Fix the top blocker and re-check; report anything you could not verify.

---

## 8. Resources and prompt

| Kind | URI / name | Returns |
|---|---|---|
| Resource | `inspiring://taste` | Root `taste.md` — the global taste profile |
| Resource | `inspiring://folder/{path}/taste` | Inherited taste for that folder path (URL-encoded), labelled root → parent → child |
| Resource | `inspiring://moodboard/{id}` | Moodboard JSON (same shape as `get_moodboard`) |
| Prompt | `use_my_taste` | Pre-filled instructions: read the taste profile and relevant folder, explain which references you will use and why, then follow the six-step director loop |

---

## 9. Hard rules the agent must follow

These are in the handshake and the edit plan; they are not optional:

1. Call `get_taste_profile` first, then `get_folder`, then `get_item` — and `log_usage` when a reference is used.
2. Ask the user which feeling they want before building; numbers cannot tell you what a person feels.
3. Show a short, plain-language plan before starting.
4. Use real footage, licensed assets (`get_assets` / `get_audio_assets`) and tested blocks (`get_motion`, skills) before drawing anything in code. Credit assets when the licence requires it.
5. Never generate AI video clips. No purple-blue gradient blobs, neon glow everywhere, spinning 3D logos or generic centred slides.
6. Sound effects come from `sound_make` / `sound_kit` or the user's files — never generated audio in code. Cuts and transitions follow the measured beat grid; endings go quiet.
7. Verify with `get_item_audio(compareWith)` or `check_my_edit`; do not render the final until the gate passes.
