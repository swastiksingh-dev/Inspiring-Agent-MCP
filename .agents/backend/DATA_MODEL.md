# Backend — Data Model (SQLite)

> **Purpose:** exact schema, migrations, FTS, and invariants. Implement this DDL verbatim
> (table/column names are part of the contract — REST, MCP, and tests depend on them).
> **Engine:** `better-sqlite3`, WAL mode, `busy_timeout=5000`, `foreign_keys=ON`.
> **Rule:** SQL lives **only** in `src/db/repos.ts`. No SQL elsewhere.
> **Requirements:** FR-LIB-08, FR-AGENT-09, FR-PRODUCT-02, NFR-REL-01.

## 1. Tables (DDL — implement exactly)

```sql
-- Schema version tracked via PRAGMA user_version (see §4).
CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  path TEXT NOT NULL UNIQUE,          -- e.g. 'Launch Videos/SaaS' (display path, '/' separated)
  emoji TEXT,
  color TEXT,                          -- hex like '#E8805F'
  sort_order INTEGER NOT NULL DEFAULT 0,
  agent_created INTEGER NOT NULL DEFAULT 0,  -- 0/1
  trashed INTEGER NOT NULL DEFAULT 0,        -- 0/1 (soft trash; see STORAGE doc)
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_folders_parent ON folders(parent_id);
CREATE INDEX idx_folders_path ON folders(path);

CREATE TABLE items (
  id TEXT PRIMARY KEY,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('video','image','gif','pdf','note','link')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  why_i_like TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',          -- JSON array of strings
  rating INTEGER CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  source_url TEXT,
  file_path TEXT,                            -- relative to homeDir, e.g. 'library/Launch Videos/SaaS/x.mp4'
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','inbox')),
  created_by TEXT NOT NULL DEFAULT 'user' CHECK (created_by IN ('user','agent')),
  agent_name TEXT,
  agent_written INTEGER NOT NULL DEFAULT 0,  -- 0/1: description written by agent, unconfirmed
  size_bytes INTEGER,
  width INTEGER, height INTEGER,
  duration_sec REAL,
  dominant_colors TEXT NOT NULL DEFAULT '[]', -- JSON array of '#RRGGBB'
  analysis_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (analysis_status IN ('pending','running','done','failed')),
  analysis_error TEXT,
  trashed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_items_folder ON items(folder_id, status);
CREATE INDEX idx_items_type ON items(type);
CREATE INDEX idx_items_status ON items(status);
CREATE INDEX idx_items_rating ON items(rating);
CREATE INDEX idx_items_created ON items(created_at DESC);

CREATE TABLE item_frames (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  frame_index INTEGER NOT NULL,
  timestamp_sec REAL NOT NULL,
  file_path TEXT NOT NULL,                   -- relative to homeDir
  is_scene_cut INTEGER NOT NULL DEFAULT 0,   -- 0/1
  UNIQUE (item_id, frame_index)
);
CREATE INDEX idx_frames_item ON item_frames(item_id, frame_index);

CREATE TABLE moodboards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE moodboard_items (
  moodboard_id TEXT NOT NULL REFERENCES moodboards(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (moodboard_id, item_id)
);

CREATE TABLE usage_log (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL DEFAULT 'unknown-agent',
  purpose TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL DEFAULT 'unknown' CHECK (outcome IN ('unknown','good','bad')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_usage_item ON usage_log(item_id, created_at DESC);

CREATE TABLE analysis_jobs (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                        -- 'video'|'image'|'gif'|'pdf'|'note'
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_jobs_status ON analysis_jobs(status, created_at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL                        -- JSON-encoded
);
-- Keys: upload_limit_mb, auto_approve, auto_approve_folder_id, theme,
--       reduced_motion, analysis_concurrency, library_location
```

## 2. Full-text search (FTS5)

```sql
CREATE VIRTUAL TABLE items_fts USING fts5(
  title, description, why_i_like, tags_text, folder_path,
  content='items', content_rowid='rowid'
);
-- Keep in sync via triggers on INSERT/UPDATE/DELETE of items (+ folder rename updates
-- folder_path for all items in that subtree). tags_text = tags joined with spaces.
-- Search query: MATCH with user input sanitised (quote phrases, strip FTS operators).
-- Fallback: if FTS query is invalid, fall back to LIKE on title/description (never error).
```

**Filters** (type, folder subtree, tag, rating, created-by, status, color) are applied as
SQL `WHERE` on `items` joined to FTS results. **Color filter:** `dominant_colors` JSON
contains the hex — filter with `LIKE '%#E8805F%'` (documented approximation; exact color
matching is a non-goal). **Sorts:** `newest` (`created_at DESC`), `rating` (`rating DESC`),
`mostUsed` (`COUNT(usage_log)` via LEFT JOIN). All sorts paginate with `LIMIT/OFFSET`.

## 3. Invariants (enforce in `core/`, test each)

1. `folders.path` is unique and reflects the real directory path. Rename/move updates the
   folder + all descendants' `path` in one transaction.
2. Every non-trashed folder has a `taste.md` on disk. Every non-trashed item has a file
   (except `type='link'` before download completes) + `item.json` sidecar.
3. `items.file_path` is always **relative** to `homeDir` in the DB (absolute only in MCP
   `get_item` output, computed at read time).
4. `status='inbox'` ⇒ `created_by='agent'` (except manual inbox moves — none in v1).
5. `agent_written=1` ⇒ last description edit was by an agent and unconfirmed by the user.
   Any user PATCH to description clears it.
6. `usage_log.outcome` starts `unknown`; only the user (REST) sets `good`/`bad`.
   Agents (`log_usage`) only set `purpose`.
7. `item_frames` rows exist only after successful video analysis; `is_scene_cut=1` rows
   come from scene detection, the rest are evenly-spaced fill frames.
8. Trashed rows (`trashed=1`) are excluded from every list/search/MCP query by default.
   Restore clears the flag; permanent delete removes the row (frames cascade).

## 4. Migrations

- `PRAGMA user_version` = current schema version (start at 1). `migrate.ts` runs
  `BEGIN; …; PRAGMA user_version = N; COMMIT;` per version, in order, idempotently.
- **Never** edit a shipped migration. Add a new version. Migrations MUST be reversible
  in spirit (document the downgrade path or why it is unnecessary — single-user local DB).
- Fresh DB = run all migrations. Existing DB = run only newer ones. Log each migration.
- **Rescan** (`core/rescan.ts`) does NOT run migrations — it wipes + rebuilds data tables
  from files/sidecars (see STORAGE doc). It must work even if `index.db` is deleted
  (fresh DB → migrate → rescan).

## 5. Repository layer (`src/db/repos.ts`)

One exported function per query (e.g. `getFolderByPath(db, path)`, `listItems(db, filters)`),
all typed, all parameterised (no string-interpolated SQL — ever). `core/` calls repos;
repos never call `core/`. JSON columns are parsed/stringified in repos, so `core/` sees
typed values (`tags: string[]`, `dominantColors: string[]`).

**Transactions:** multi-step core operations (create folder = dir + taste + row) use
`db.transaction()` in `core/`, with filesystem steps ordered so a crash leaves a
recoverable state (dir first, DB row second; rescan heals orphans).
