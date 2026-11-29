import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { migrate } from './migrate.js';

export function openDb(homeDir: string): Database.Database {
  fs.mkdirSync(homeDir, { recursive: true });
  const db = new Database(path.join(homeDir, 'index.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  migrate(db);
  return db;
}

/**
 * Flush the write-ahead log into index.db, then release the handle so the
 * database file can be copied or replaced. Used when the library is moved at
 * runtime (see `reopenDatabaseAtNewHome` in core/paths.ts).
 */
export function checkpointAndCloseDb(db: Database.Database): void {
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
}

/**
 * Low-level switch used by `POST /api/settings/move-library` after the files
 * and home pointer have been copied. Signature expected by Agent 7's route:
 * `(db, newHomeDir) => newDbHandle`. Callers must also point `ctx.config` and
 * any other stored db references at the returned handle.
 */
export function reopenDatabaseAtNewHome(
  db: Database.Database,
  homeDir: string,
): Database.Database {
  checkpointAndCloseDb(db);
  return openDb(homeDir);
}
