/** Version 1 DDL. Table/column names are the REST/MCP contract (DATA_MODEL.md §1). */
export const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  path TEXT NOT NULL UNIQUE,
  emoji TEXT,
  color TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  agent_created INTEGER NOT NULL DEFAULT 0,
  trashed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_folders_path ON folders(path);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('video','image','gif','pdf','note','link')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  why_i_like TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  rating INTEGER CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  source_url TEXT,
  file_path TEXT,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','inbox')),
  created_by TEXT NOT NULL DEFAULT 'user' CHECK (created_by IN ('user','agent')),
  agent_name TEXT,
  agent_written INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER,
  width INTEGER, height INTEGER,
  duration_sec REAL,
  dominant_colors TEXT NOT NULL DEFAULT '[]',
  analysis_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (analysis_status IN ('pending','running','done','failed')),
  analysis_error TEXT,
  comments TEXT NOT NULL DEFAULT '[]',
  trashed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_folder ON items(folder_id, status);
CREATE INDEX IF NOT EXISTS idx_items_type ON items(type);
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_rating ON items(rating);
CREATE INDEX IF NOT EXISTS idx_items_created ON items(created_at DESC);

CREATE TABLE IF NOT EXISTS item_frames (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  frame_index INTEGER NOT NULL,
  timestamp_sec REAL NOT NULL,
  file_path TEXT NOT NULL,
  is_scene_cut INTEGER NOT NULL DEFAULT 0,
  UNIQUE (item_id, frame_index)
);
CREATE INDEX IF NOT EXISTS idx_frames_item ON item_frames(item_id, frame_index);

CREATE TABLE IF NOT EXISTS moodboards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS moodboard_items (
  moodboard_id TEXT NOT NULL REFERENCES moodboards(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (moodboard_id, item_id)
);

CREATE TABLE IF NOT EXISTS usage_log (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL DEFAULT 'unknown-agent',
  purpose TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL DEFAULT 'unknown' CHECK (outcome IN ('unknown','good','bad')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_usage_item ON usage_log(item_id, created_at DESC);

CREATE TABLE IF NOT EXISTS analysis_jobs (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON analysis_jobs(status, created_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Standalone FTS5 table (not external-content): triggers own sync, so
-- DELETE/INSERT rebuild works without mapping nonexistent content columns.
CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
  title, description, why_i_like, tags_text, folder_path
);

CREATE TRIGGER IF NOT EXISTS items_ai AFTER INSERT ON items BEGIN
  INSERT INTO items_fts(rowid, title, description, why_i_like, tags_text, folder_path)
  VALUES (new.rowid, new.title, new.description, new.why_i_like,
    COALESCE((SELECT group_concat(value, ' ') FROM json_each(new.tags)), ''),
    COALESCE((SELECT path FROM folders WHERE id = new.folder_id), ''));
END;
CREATE TRIGGER IF NOT EXISTS items_ad AFTER DELETE ON items BEGIN
  DELETE FROM items_fts WHERE rowid = old.rowid;
END;
CREATE TRIGGER IF NOT EXISTS items_au AFTER UPDATE ON items BEGIN
  DELETE FROM items_fts WHERE rowid = old.rowid;
  INSERT INTO items_fts(rowid, title, description, why_i_like, tags_text, folder_path)
  VALUES (new.rowid, new.title, new.description, new.why_i_like,
    COALESCE((SELECT group_concat(value, ' ') FROM json_each(new.tags)), ''),
    COALESCE((SELECT path FROM folders WHERE id = new.folder_id), ''));
END;
`;
