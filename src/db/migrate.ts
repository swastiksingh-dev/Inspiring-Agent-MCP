import type { Database } from 'better-sqlite3';
import { SCHEMA_V1 } from './schema.js';

export const CURRENT_SCHEMA_VERSION = 1;

/** Idempotent, versioned migrations (DATA_MODEL.md §4). */
export function migrate(db: Database): void {
  const current = Number(db.pragma('user_version', { simple: true }));
  if (current >= CURRENT_SCHEMA_VERSION) return;
  if (current > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Database schema version ${current} is newer than supported version.`);
  }
  const apply = db.transaction(() => {
    db.exec(SCHEMA_V1);
    db.pragma(`user_version = ${CURRENT_SCHEMA_VERSION}`);
  });
  apply();
}
