import { Check, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type ItemSummary } from '../api/client.js';
import {
  useApproveInbox,
  useBulkApprove,
  useBulkReject,
  useFolders,
  useInbox,
  useTrashWithUndo,
} from '../api/hooks.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Chips.js';
import { EmptyState } from '../components/ui/EmptyState.js';
import { ErrorState } from '../components/ui/ErrorState.js';
import { FolderPicker } from '../components/ui/FolderPicker.js';
import { focusRing } from '../components/ui/Input.js';
import { Thumb } from '../components/ui/Thumb.js';
import { Skeleton } from '../components/ui/Skeleton.js';
import { useUiStore } from '../store.js';

export function InboxScreen() {
  const navigate = useNavigate();
  const inbox = useInbox();
  const folders = useFolders(undefined, 10);
  const approve = useApproveInbox();
  const trashWithUndo = useTrashWithUndo();
  const bulkApprove = useBulkApprove();
  const bulkReject = useBulkReject();
  const pushToast = useUiStore((state) => state.pushToast);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(0);
  const [folderId, setFolderId] = useState<string | null>('');
  const items = inbox.data?.items ?? [];
  // "All categories" is the default destination — use the first folder so the
  // user can approve straight away without picking one for every item.
  const targetFolder = folderId || folders.data?.folders[0]?.id || null;

  const doApprove = async (item: ItemSummary) => {
    if (!targetFolder) {
      pushToast({ title: 'Create a folder first', message: 'Approved items need a destination folder.', tone: 'error' });
      return;
    }
    await approve.mutateAsync({ id: item.id, folderId: targetFolder });
    pushToast({ title: `Approved “${item.title}”`, tone: 'success' });
  };
  const doReject = async (item: ItemSummary) => {
    // One reject call trashes the item; the toast offers a real restore.
    await trashWithUndo({
      kind: 'item',
      id: item.id,
      label: item.title,
      remove: () => api.rejectInbox(item.id),
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
      const current = items[active];
      if (event.key === 'j' || event.key === 'J') {
        event.preventDefault();
        setActive((value) => Math.min(value + 1, items.length - 1));
      } else if (event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        setActive((value) => Math.max(value - 1, 0));
      } else if ((event.key === 'a' || event.key === 'A') && current) {
        event.preventDefault();
        void doApprove(current);
      } else if ((event.key === 'd' || event.key === 'D') && current) {
        event.preventDefault();
        void doReject(current);
      } else if (event.key === 'Enter' && current) {
        event.preventDefault();
        navigate(`/item/${current.id}`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-6 md:px-6 lg:pb-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mono-label mb-2 text-accent">Review queue</p>
          <h1 tabIndex={-1} className="font-mono text-2xl font-bold text-text outline-none">Inbox</h1>
          <p className="mt-1 text-[13px] text-muted">
            {items.length} agent save{items.length === 1 ? '' : 's'} waiting for approval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="mono-label">Approve into</span>
          <FolderPicker folders={folders.data?.folders ?? []} value={folderId} onChange={setFolderId} allowAll />
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface px-4 py-2 font-mono text-[11px] text-muted">
        <span><kbd className="text-accent">J</kbd>/<kbd className="text-accent">K</kbd> move</span>
        <span><kbd className="text-accent">A</kbd> approve</span>
        <span><kbd className="text-accent">D</kbd> delete</span>
        <span><kbd className="text-accent">↵</kbd> open</span>
      </div>

      {selected.size > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-accent/40 bg-accent/5 px-4 py-3">
          <span className="font-mono text-[13px] text-accent">{selected.size} selected</span>
          <Button size="sm" variant="primary" loading={bulkApprove.isPending} disabled={!targetFolder} onClick={() => void bulkApprove.mutateAsync({ ids: [...selected], folderId: targetFolder ?? '' }).then(() => setSelected(new Set()))}>
            <Check size={14} /> Approve all
          </Button>
          <Button size="sm" variant="ghost" loading={bulkReject.isPending} onClick={() => void bulkReject.mutateAsync([...selected]).then(() => setSelected(new Set()))}>
            <Trash2 size={14} /> Reject all
          </Button>
        </div>
      ) : null}

      {inbox.isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((index) => <Skeleton key={index} className="h-24 w-full" />)}</div>
      ) : inbox.isError ? (
        <ErrorState message={(inbox.error as Error).message} onRetry={() => void inbox.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          mascot="sleep"
          title="Inbox zero"
          message="Your agents haven't saved anything yet. Ask one to save a reference and it will appear here."
        />
      ) : (
        <ul className="space-y-2" role="list" aria-label="Inbox items">
          {items.map((item, index) => (
            <li key={item.id}>
              <div
                className={`flex items-center gap-3 rounded-card border bg-surface p-3 transition-colors ${
                  index === active ? 'border-accent/60' : 'border-border'
                }`}
                onClick={() => setActive(index)}
              >
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggle(item.id)}
                  aria-label={`Select ${item.title}`}
                  className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`}
                />
                <button type="button" onClick={() => navigate(`/item/${item.id}`)} className="h-14 w-24 shrink-0 overflow-hidden rounded-thumb bg-raised">
                  <Thumb path={item.thumbnailPath} alt={item.title} fallbackLabel={item.type} className="h-full w-full object-cover" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-mono text-[13px] font-semibold text-text">{item.title}</span>
                    <Badge tone="info">{item.agentName ?? 'agent'}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[13px] text-muted">{item.description || 'No description yet.'}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="primary" loading={approve.isPending} onClick={() => void doApprove(item)}>
                    <Check size={14} /> <span className="hidden sm:inline">Approve</span>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void doReject(item)} aria-label={`Delete ${item.title}`}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
