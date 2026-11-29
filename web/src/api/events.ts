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
  'link.progress',
  'link.completed',
  'link.failed',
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
  const jobId = typeof payload.jobId === 'string' ? payload.jobId : id;
  switch (type) {
    case 'item.created':
    case 'item.updated':
    case 'item.deleted':
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.folders });
      void qc.invalidateQueries({ queryKey: keys.trash });
      if (id) void qc.invalidateQueries({ queryKey: keys.item(id) });
      break;
    case 'folder.changed':
      void qc.invalidateQueries({ queryKey: keys.folders });
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.trash });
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
    case 'link.progress':
      if (jobId) {
        const percent = typeof payload.percent === 'number' ? payload.percent : 0;
        useUiStore.getState().upsertLinkDownload({
          jobId,
          url: typeof payload.url === 'string' ? payload.url : '',
          percent,
          status: 'downloading',
        });
      }
      break;
    case 'link.completed':
      if (jobId) {
        useUiStore.getState().upsertLinkDownload({ jobId, percent: 100, status: 'done' });
        window.setTimeout(() => useUiStore.getState().removeLinkDownload(jobId), 3000);
      }
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.inbox });
      void qc.invalidateQueries({ queryKey: keys.folders });
      break;
    case 'link.failed':
      if (jobId) {
        useUiStore.getState().upsertLinkDownload({ jobId, status: 'failed' });
        window.setTimeout(() => useUiStore.getState().removeLinkDownload(jobId), 5000);
      }
      void qc.invalidateQueries({ queryKey: keys.inbox });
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
      // Invalidation always runs: pausing Activity must never freeze the library.
      let payload: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse((raw as MessageEvent<string>).data);
        if (parsed && typeof parsed === 'object') payload = parsed as Record<string, unknown>;
      } catch {
        payload = {};
      }
      const event: ActivityEvent = { id: `${Date.now()}-${sequence++}`, type, payload, at: Date.now() };
      // `paused` filters only the Activity feed listener, not query invalidation.
      if (!paused) for (const listener of listeners) listener(event);
      invalidate(qc, type, payload);
    });
  }

  return () => {
    es.close();
    if (source === es) source = null;
  };
}
