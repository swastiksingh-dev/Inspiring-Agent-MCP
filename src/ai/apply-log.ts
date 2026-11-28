import { randomUUID } from 'node:crypto';

/** In-memory undo log. Applied AI proposals can be reversed for this server process. */
export type UndoEntry =
  | { kind: 'taste'; folderId: string; before: string }
  | { kind: 'item'; itemId: string; before: Record<string, unknown> }
  | { kind: 'tags'; itemId: string; before: string[] }
  | { kind: 'comment'; itemId: string; commentId: string }
  | { kind: 'note'; itemId: string };

const log = new Map<string, UndoEntry>();

export function recordUndo(entry: UndoEntry): string {
  const token = randomUUID();
  log.set(token, entry);
  if (log.size > 200) {
    const oldest = log.keys().next().value;
    if (oldest) log.delete(oldest);
  }
  return token;
}

export function takeUndo(token: string): UndoEntry | null {
  const entry = log.get(token) ?? null;
  if (entry) log.delete(token);
  return entry;
}
