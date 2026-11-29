import { useQueries } from '@tanstack/react-query';
import { ChevronRight, FolderHeart, FolderPlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, type ItemSummary } from '../api/client.js';
import {
  useBreadcrumbs,
  useCreateFolder,
  useFolders,
  useItems,
  usePatchFolder,
  useTrashWithUndo,
} from '../api/hooks.js';
import { Breadcrumbs } from '../components/Breadcrumbs.js';
import { ItemGrid } from '../components/ItemGrid.js';
import { TasteEditor } from '../components/TasteEditor.js';
import { Button } from '../components/ui/Button.js';
import { Chip } from '../components/ui/Chips.js';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { Sheet } from '../components/ui/Sheet.js';
import { Input } from '../components/ui/Input.js';
import { useUiStore } from '../store.js';

export function FolderScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const folders = useFolders(undefined, 10);
  const breadcrumbs = useBreadcrumbs(id);
  const create = useCreateFolder();
  const patch = usePatchFolder();
  const trashWithUndo = useTrashWithUndo();
  const pushToast = useUiStore((state) => state.pushToast);
  const setUploadOpen = useUiStore((state) => state.setUploadOpen);
  const filterType = useUiStore((state) => state.filterType);
  const minRating = useUiStore((state) => state.minRating);
  const filterTag = useUiStore((state) => state.filterTag);
  const sortBy = useUiStore((state) => state.sortBy);
  const createdByFilter = useUiStore((state) => state.createdByFilter);
  const [searchParams, setSearchParams] = useSearchParams();
  const [includeSub, setIncludeSub] = useState(() =>
    /^(1|true)$/i.test(searchParams.get('includeSubfolders') ?? ''),
  );

  // Deep links can carry `?includeSubfolders=1`; reflect them on refresh.
  useEffect(() => {
    setIncludeSub(/^(1|true)$/i.test(searchParams.get('includeSubfolders') ?? ''));
  }, [searchParams]);

  const toggleIncludeSub = (next: boolean) => {
    setIncludeSub(next);
    const params = new URLSearchParams(searchParams);
    if (next) params.set('includeSubfolders', '1');
    else params.delete('includeSubfolders');
    setSearchParams(params, { replace: true });
  };
  const [tasteOpen, setTasteOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [newSub, setNewSub] = useState(false);
  const [subName, setSubName] = useState('');
  const [deleting, setDeleting] = useState(false);

  const folder = folders.data?.folders.find((candidate) => candidate.id === id);
  const children = (folders.data?.folders ?? []).filter((candidate) => candidate.parentId === id);
  const descendantIds = useMemo(() => {
    const all = folders.data?.folders ?? [];
    const result: string[] = [];
    const visit = (parent: string) => {
      for (const child of all.filter((candidate) => candidate.parentId === parent)) {
        result.push(child.id);
        visit(child.id);
      }
    };
    visit(id);
    return result;
  }, [folders.data?.folders, id]);

  const params = {
    limit: 100,
    ...(filterType ? { type: filterType as 'video' } : {}),
    ...(minRating ? { minRating } : {}),
    ...(filterTag ? { tag: filterTag } : {}),
    ...(createdByFilter ? { createdBy: createdByFilter } : {}),
    // REST param requested from Agent 7. The descendant merge below is kept as
    // a fallback until the endpoint understands `includeSubfolders`.
    ...(includeSub ? { includeSubfolders: true } : {}),
    sort: sortBy === 'agentFirst' ? ('newest' as const) : sortBy,
  };
  const own = useItems({ ...params, folderId: id });
  const subQueries = useQueries({
    queries: descendantIds.map((folderId) => ({
      queryKey: ['items', { ...params, folderId }],
      queryFn: () => api.listItems({ ...params, folderId }),
      enabled: includeSub,
    })),
  });
  const items = useMemo<ItemSummary[]>(() => {
    const merged = [...(own.data?.items ?? [])];
    // Once the REST param lands, `own` already contains descendants — dedupe.
    const seen = new Set(merged.map((item) => item.id));
    for (const query of subQueries) {
      for (const item of query.data?.items ?? []) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged.sort((a, b) => {
      if (sortBy === 'agentFirst') {
        const agentDiff = Number(b.createdBy === 'agent') - Number(a.createdBy === 'agent');
        if (agentDiff) return agentDiff;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [own.data?.items, subQueries, sortBy]);
  const loading = own.isLoading || (includeSub && subQueries.some((query) => query.isLoading));

  if (!folder && !folders.isLoading) {
    return (
      <div className="p-8">
        <h1 tabIndex={-1} className="font-mono text-xl outline-none">Folder not found.</h1>
        <Button className="mt-4" onClick={() => navigate('/')}>Back to library</Button>
      </div>
    );
  }

  const saveRename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === folder?.name) {
      setRenaming(false);
      return;
    }
    try {
      await patch.mutateAsync({ id, name: trimmed });
      setRenaming(false);
    } catch (error) {
      pushToast({ title: 'Rename failed', message: (error as Error).message, tone: 'error' });
    }
  };

  return (
    <div className="mx-auto flex max-w-[1600px] gap-5 px-4 pb-24 pt-5 md:px-6 lg:pb-10">
      <div className="min-w-0 flex-1">
        <Breadcrumbs folders={breadcrumbs.data?.breadcrumbs ?? []} />
        <div className="mb-6 mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {renaming ? (
              <Input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => void saveRename()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveRename();
                  if (event.key === 'Escape') setRenaming(false);
                }}
                aria-label="Folder name"
                className="font-mono text-xl"
              />
            ) : (
              <h1 tabIndex={-1} className="truncate font-mono text-2xl font-bold text-text outline-none">
                {folder?.emoji ? `${folder.emoji} ` : ''}{folder?.name ?? 'Loading…'}
              </h1>
            )}
            <p className="mt-1 text-[13px] text-muted">
              {own.data?.total ?? 0} item(s) · {children.length} subfolder(s) ·{' '}
              <code className="font-mono text-accent">{folder?.path}</code>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setTasteOpen(true)}>
              <FolderHeart size={14} /> Edit taste
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setUploadOpen(true, id)}>
              Upload here
            </Button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button variant="ghost" size="sm" iconOnly aria-label="Folder actions">
                  <MoreHorizontal size={17} />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" sideOffset={6} className="z-[60] min-w-[200px] rounded-control border border-border bg-raised p-1 shadow-2xl">
                  <DropdownMenu.Item className="menu-item" onSelect={() => { setName(folder?.name ?? ''); setRenaming(true); }}>
                    <Pencil size={14} /> Rename
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="menu-item" onSelect={() => setNewSub(true)}>
                    <FolderPlus size={14} /> New subfolder
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="menu-item text-danger" onSelect={() => setDeleting(true)}>
                    <Trash2 size={14} /> Delete folder
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </div>

        {newSub ? (
          <div className="mb-5 flex gap-2">
            <Input autoFocus value={subName} onChange={(event) => setSubName(event.target.value)}
              placeholder="Subfolder name" aria-label="New subfolder name"
              onKeyDown={(event) => {
                if (event.key === 'Enter' && subName.trim()) {
                  void create.mutateAsync({ parentId: id, name: subName.trim() }).then(() => { setSubName(''); setNewSub(false); });
                }
                if (event.key === 'Escape') setNewSub(false);
              }} />
            <Button variant="primary" size="sm" onClick={() => void create.mutateAsync({ parentId: id, name: subName.trim() }).then(() => { setSubName(''); setNewSub(false); })}>Create</Button>
          </div>
        ) : null}

        {children.length > 0 ? (
          <section className="mb-7">
            <h2 className="mono-label mb-3">Subfolders</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {children.map((child) => (
                <Link key={child.id} to={`/folder/${child.id}`}
                  className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 transition-colors hover:border-accent/40 hover:bg-raised">
                  <span className="text-xl" aria-hidden="true">{child.emoji ?? '▦'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[13px] font-semibold text-text">{child.name}</span>
                    <span className="mono-label">{child.itemCount} items</span>
                  </span>
                  <ChevronRight size={14} className="text-muted" />
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-mono text-lg font-semibold text-text">References</h2>
          <Chip onClick={() => toggleIncludeSub(!includeSub)} active={includeSub}>
            Include subfolders
          </Chip>
        </div>
        <ItemGrid items={items} loading={loading} onOpen={(item: ItemSummary) => navigate(`/item/${item.id}`)}
          onUpload={() => setUploadOpen(true, id)}
          emptyTitle="Nothing here yet"
          emptyMessage="Upload a reference into this folder, or tell your agent to save one to your Inbox." />
      </div>

      {folder ? (
        <aside className="sticky top-5 hidden h-fit max-h-[calc(100vh-100px)] w-[360px] shrink-0 overflow-y-auto self-start rounded-card border border-border bg-surface p-4 lg:block">
          <TasteEditor folder={folder} />
        </aside>
      ) : null}
      <Sheet open={tasteOpen && Boolean(folder)} onOpenChange={setTasteOpen} title={`Taste · ${folder?.name ?? ''}`} description="What your agent should know about references here.">
        {folder ? <div className="p-4"><TasteEditor folder={folder} /></div> : null}
      </Sheet>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title="Move this folder to Trash?"
        description="The folder and its references move to Trash — nothing is deleted yet. Undo from the toast or restore it in Settings." danger confirmLabel="Move to Trash"
        onConfirm={async () => {
          await trashWithUndo({
            kind: 'folder',
            id,
            label: folder?.name ?? 'folder',
            remove: () => api.deleteFolder(id),
            after: () => navigate('/'),
          });
        }} />
    </div>
  );
}
