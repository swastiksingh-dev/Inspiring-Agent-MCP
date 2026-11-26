import type { QueryClient } from '@tanstack/react-query';
import { keys } from './hooks.js';
import { useUiStore } from '../store.js';

/** SSE → TanStack Query invalidation. Server data is never mirrored into client state. */
export interface ActivityEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  at: number;
}

const EVENTS = [
  'item.created',
  'item.updated',
  'item.deleted',
  'folder.changed',
  'taste.updated',
  'analysis.started',
  'analysis.progress',
  'analysis.completed',
  'analysis.failed',
  'inbox.received',
  'usage.logged',
  'moodboard.changed',
  'backup.completed',
  'rescan.completed',
] as const;

let source: EventSource | null = null;
let paused = false;
let sequence = 0;
const listeners = new Set<(event: ActivityEvent) => void>();

export function subscribeActivity(listener: (event: ActivityEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setEventsPaused(value: boolean): void {
  paused = value;
}

function invalidate(qc: QueryClient, type: string, payload: Record<string, unknown>): void {
  const id = typeof payload.id === 'string' ? payload.id : undefined;
  const itemId = typeof payload.itemId === 'string' ? payload.itemId : id;
  switch (type) {
    case 'item.created':
    case 'item.updated':
    case 'item.deleted':
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.folders });
      if (id) void qc.invalidateQueries({ queryKey: keys.item(id) });
      break;
    case 'folder.changed':
      void qc.invalidateQueries({ queryKey: keys.folders });
      void qc.invalidateQueries({ queryKey: keys.items() });
      break;
    case 'taste.updated':
      if (id) void qc.invalidateQueries({ queryKey: keys.taste(id) });
      break;
    case 'analysis.started':
    case 'analysis.progress':
    case 'analysis.completed':
    case 'analysis.failed':
      if (id) void qc.invalidateQueries({ queryKey: keys.item(id) });
      void qc.invalidateQueries({ queryKey: keys.items() });
      break;
    case 'inbox.received':
      void qc.invalidateQueries({ queryKey: keys.inbox });
      useUiStore.getState().celebrate();
      break;
    case 'usage.logged':
      if (itemId) {
        void qc.invalidateQueries({ queryKey: keys.usage(itemId) });
        void qc.invalidateQueries({ queryKey: keys.item(itemId) });
      }
      break;
    case 'moodboard.changed':
      void qc.invalidateQueries({ queryKey: keys.boards });
      if (id) void qc.invalidateQueries({ queryKey: keys.board(id) });
      break;
    case 'backup.completed':
      void qc.invalidateQueries({ queryKey: keys.backups });
      break;
    case 'rescan.completed':
      void qc.invalidateQueries();
      break;
    default:
      break;
  }
}

/** Open the single EventSource. Safe to call once per app mount. */
export function startEventStream(qc: QueryClient): () => void {
  if (source) return () => undefined;
  const es = new EventSource('/api/events');
  source = es;

  es.addEventListener('open', () => {
    // Reconnect: cheap and correct — refetch everything once.
    void qc.invalidateQueries();
  });

  for (const type of EVENTS) {
    es.addEventListener(type, (raw) => {
      if (paused) return;
      let payload: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse((raw as MessageEvent<string>).data);
        if (parsed && typeof parsed === 'object') payload = parsed as Record<string, unknown>;
      } catch {
        payload = {};
      }
      const event: ActivityEvent = { id: `${Date.now()}-${sequence++}`, type, payload, at: Date.now() };
      for (const listener of listeners) listener(event);
      invalidate(qc, type, payload);
    });
  }

  return () => {
    es.close();
    if (source === es) source = null;
  };
}
