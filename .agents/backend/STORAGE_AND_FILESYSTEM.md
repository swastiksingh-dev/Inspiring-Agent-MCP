# Backend — Storage & Filesystem

> **Purpose:** the on-disk truth. The database is an index; **files + sidecars are the
> library**. Everything here must survive backup, git, and manual inspection in Finder.
> **Requirements:** FR-LIB-01…10, FR-PRODUCT-03, NFR-REL-01.

## 1. Home layout (default `~/InspiringAgent/`)

```text
~/InspiringAgent/
├── library/                          # approved items, folders mirror categories
│   └── Launch Videos/
│       ├── taste.md                  # auto-created (see §3)
│       ├── SaaS/
│       │   ├── taste.md
│       │   ├── vercel-launch.mp4
│       │   ├── vercel-launch.item.json          # sidecar (see §4)
│       │   └── vercel-launch.mp4.analysis/      # analysis artefacts (see §5)
│       │       ├── thumb.jpg
│       │       ├── frames/frame-001.jpg … frame-012.jpg
│       │       ├── contact-sheet.jpg
│       │       └── analysis.json
│       └── taste.md
├── inbox/                            # agent-saved items awaiting approval (same shape as library/)
├── .trash/                           # trashed folders/items (see §6)
├── index.db                          # SQLite (rebuildable — never the only copy)
├── backups/                          # backup zips (see §7)
├── tools/                            # yt-dlp binary (first-use download, Session 3)
└── settings.json                     # optional mirror of settings table (for backup portability)
```

- Override with `INSPIRING_AGENT_HOME` or `--home`. Resolve to an absolute path at startup.
- `library/`, `inbox/`, `.trash/`, `backups/`, `tools/` are created on first run.
- Root `library/taste.md` is the **global taste profile** (FR-LIB-05).

## 2. Folders mirror categories

- Creating a folder (UI, REST, or MCP `create_folder`) creates: real directory +
  `taste.md` (template) + `folders` DB row — in that order, in one logical operation.
- Renaming/moving a folder renames/moves the directory and updates `path` for the folder
  + all descendants in one DB transaction. Open file handles are closed first (Windows).
- Folder names: trim, reject empty / `.` / `..` / names containing `/` or `\` or NUL.
  Slug for DB `slug` column: lowercase, non-alphanumeric → `-`, collapsed, max 80 chars.
  Display name keeps original casing/unicode; directory name = display name (slugified
  only if it contains filesystem-unsafe chars — document the mapping in the handoff).

## 3. `taste.md` — template, editing, inheritance

**Template (exact, FR-LIB-04):**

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

- Created automatically for every folder (root included) if missing. Never overwrite an
  existing `taste.md` on rescan — only create when absent.
- Edited in the dashboard (textarea + live preview, autosave with debounce, "last saved"
  indicator). `PUT /api/folders/:id/taste` writes atomically (temp + rename) and emits
  `taste.updated`. Markdown is rendered safely (no raw HTML — see SECURITY.md).
- **Inheritance (FR-LIB-05):** `core/taste.ts` `getInheritedTaste(folderId)` walks
  root → parent → child, reads each `taste.md`, and returns
  `[{ level: 'root'|'parent'|'child', path, content }]` in that order. MCP `get_folder`
  and resource `inspiring://folder/{path}/taste` return this chain. The dashboard shows
  the chain with per-level labels and a "this folder only" toggle.

## 4. Sidecars (`item.json`)

- One sidecar per item, named `<filename>.item.json` next to the file
  (e.g. `vercel-launch.item.json`). Contents (JSON, pretty-printed, UTF-8):
  `{ id, type, title, description, whyILike, tags, rating, sourceUrl, status, createdBy,
  agentName, agentWritten, createdAt, updatedAt }`.
- Written on create + on every metadata update (atomic temp+rename). Read by **rescan**
  to rebuild the DB. This is what makes the library portable and git/backup-safe.
- Analysis results do **not** go in the sidecar — they go in `analysis.json` (§5).
  Sidecar = user/agent-authored truth; `analysis.json` = machine-derived cache.

## 5. Analysis artefacts (`<file>.analysis/`)

```text
<file>.analysis/
├── thumb.jpg            # poster/thumbnail (video: first frame or scene-cut frame; image: resized)
├── frames/frame-001.jpg …   # up to 12 key frames (video only)
├── contact-sheet.jpg    # grid of key frames with timestamps burned in (video only)
└── analysis.json        # { durationSec, width, height, fps, sceneTimestamps, dominantColors,
                         #   pageCount?, analyzedAt, toolVersions: { ffmpeg, sharp } }
```

- Directory name = `<filename>.analysis` (e.g. `vercel-launch.mp4.analysis/`).
- Artefacts are **cached and regenerable**: deleting them + retry-analysis recreates them.
  Thumbnails are generated once and cached (NFR-PERF-01) — never regenerate on every read.
- `item_frames` DB rows mirror `frames/` + `analysis.json` (DB for fast queries, files for truth).

## 6. Trash (safe deletion)

- Delete (folder/item) = move directory/file to `.trash/<timestamp>-<slug>/` + set
  `trashed=1` in DB. Never `rm -rf` on user delete. Permanent delete is a separate,
  explicit action (`DELETE /api/trash/:kind/:id`) with UI confirm.
- Restore moves it back to its original path (or a sibling with numeric suffix if the
  path is now occupied — never overwrite, FR-LIB-09) and clears `trashed`.
- `.trash/` is excluded from rescan, search, MCP, and backups' "library" counts
  (backups include it only if the user opts in — default: exclude, note in UI).

## 7. Backup / restore / export

- **Backup** (`POST /api/backup`): zip `library/` + `inbox/` + all `*.item.json` +
  `index.db` + `settings.json` into `backups/inspiring-agent-YYYYMMDD-HHMMSS.zip`
  (archiver, atomic temp+rename). Exclude `.trash/`, `tools/`, `backups/` itself.
- **Restore** (`POST /api/backup/restore`): validate zip entries (zip-slip check —
  every entry must resolve inside the restore dir), unzip to temp, require
  `{ confirmed: true }`, swap in, rebuild index via rescan, emit `rescan.completed`.
- **Export** single folder/moodboard: zip just that subtree (+ its sidecars/analysis).
- **Rescan** (`POST /api/rescan`): walk `library/` + `inbox/`, read every `*.item.json`,
  rebuild `folders`/`items`/`item_frames` from disk (folders from directories + `taste.md`
  presence). Returns `{ folders, items, durationMs }`. This is the disaster-recovery path
  (FR-LIB-08) — test it by deleting `index.db`.

## 8. Atomic writes & cross-platform rules

- **Every** file write (sidecar, `taste.md`, `analysis.json`, backup zip): write to
  `<name>.tmp-<pid>` in the same directory, `fsync`, then `rename`. A crash never leaves
  a half-written file visible under its real name.
- **Never overwrite silently:** if the target exists, append `-2`, `-3`, … (FR-LIB-09).
- **Paths:** always use `path.join`/`path.resolve` (never string concat with `/`).
  `safeJoin(homeDir, userPath)` resolves and asserts containment. Windows: handle
  `EBUSY`/`EPERM` with 3 retries + backoff; close DB before moving files it references.
- **Case sensitivity:** macOS/Windows filesystems may be case-insensitive. Folder-name
  uniqueness checks MUST be case-insensitive (`COLLATE NOCASE` / lowercased compare).
