import fs from 'node:fs';
import type { Database } from 'better-sqlite3';
import { SCHEMA_V1 } from './schema.js';

export const CURRENT_SCHEMA_VERSION = 2;

const rebuilt = new WeakSet<Database>();

/** True when this connection started from an incompatible legacy database. */
export function schemaWasRebuilt(db: Database): boolean {
  return rebuilt.has(db);
}

function columns(db: Database, table: string): string[] {
  return (db.pragma(`table_info('${table}')`) as Array<{ name: string }>).map((row) => row.name);
}

/**
 * Early builds used integer IDs and an `item_frames."index"` column. Those
 * tables cannot be altered in place into the v1 contract, so keep a dated copy
 * of the old file and rebuild the index. Files + sidecars remain the source of
 * truth; the CLI rescans immediately after this repair.
 */
function isLegacy(db: Database): boolean {
  if (Number(db.pragma('user_version', { simple: true })) !== 0) return false;
  const frameColumns = columns(db, 'item_frames');
  return frameColumns.length > 0 && !frameColumns.includes('frame_index');
}

function backupLegacyFile(db: Database): void {
  const file = db.name;
  if (!file || file === ':memory:') return;
  try {
    fs.copyFileSync(file, `${file}.legacy-${Date.now()}`);
  } catch {
    // A missing/unreadable backup must not block startup — the library files
    // are still intact and the index is rebuildable.
  }
}

/** Idempotent, versioned migrations (DATA_MODEL.md §4). */
export function migrate(db: Database): void {
  const current = Number(db.pragma('user_version', { simple: true }));
  if (current >= CURRENT_SCHEMA_VERSION && !isLegacy(db)) return;
  if (current > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Database schema version ${current} is newer than supported version.`);
  }

  const legacy = isLegacy(db);
  if (legacy) backupLegacyFile(db);

  const apply = db.transaction(() => {
    if (legacy) {
      for (const table of [
        'items_fts',
        'usage_log',
        'moodboard_items',
        'moodboards',
        'item_frames',
        'items',
        'folders',
        'analysis_jobs',
        'settings',
        'schema_meta',
      ]) {
        db.exec(`DROP TABLE IF EXISTS "${table}"`);
      }
    }
    db.exec(SCHEMA_V1);
    // v2 adds AI comments. SCHEMA_V1 already includes it for fresh databases;
    // this ALTER upgrades libraries created by v1 in place.
    if (!columns(db, 'items').includes('comments')) {
      db.exec("ALTER TABLE items ADD COLUMN comments TEXT NOT NULL DEFAULT '[]'");
    }
    db.pragma(`user_version = ${CURRENT_SCHEMA_VERSION}`);
  });
  apply();
  if (legacy) rebuilt.add(db);
}
