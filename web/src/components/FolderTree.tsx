import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ChevronRight,
  Folder as FolderIcon,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Folder } from '../api/client.js';
import {
  useCreateFolder,
  useFolders,
  useMoveFolder,
  usePatchFolder,
  useTrashWithUndo,
} from '../api/hooks.js';
import { useUiStore } from '../store.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';
import { Input } from './ui/Input.js';

export function FolderTree({ activeId }: { activeId?: string }) {
  const { data, isLoading, isError } = useFolders(undefined, 10);
  const create = useCreateFolder();
  const patch = usePatchFolder();
  const move = useMoveFolder();
  const trashWithUndo = useTrashWithUndo();
  const pushToast = useUiStore((state) => state.pushToast);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [creatingUnder, setCreatingUnder] = useState<string | null | undefined>(undefined);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const folders = data?.folders ?? [];
  const children = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    for (const folder of folders) {
      const key = folder.parentId ?? null;
      map.set(key, [...(map.get(key) ?? []), folder]);
    }
    for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    return map;
  }, [folders]);

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submitCreate = async (parentId: string | null) => {
    const name = newName.trim();
    if (!name) return;
    try {
      await create.mutateAsync({ parentId, name });
      setExpanded((current) => new Set(parentId ? [...current, parentId] : current));
      setNewName('');
      setCreatingUnder(undefined);
      pushToast({ title: 'Folder created', message: name, tone: 'success' });
    } catch (error) {
      pushToast({ title: 'Could not create folder', message: (error as Error).message, tone: 'error' });
    }
  };

  const submitRename = async (folder: Folder) => {
    const name = renameValue.trim();
    if (!name || name === folder.name) {
      setRenamingId(null);
      return;
    }
    try {
      await patch.mutateAsync({ id: folder.id, name });
      setRenamingId(null);
    } catch (error) {
      pushToast({ title: 'Rename failed', message: (error as Error).message, tone: 'error' });
    }
  };

  const performMove = async (id: string, newParentId: string | null) => {
    if (id === newParentId) return;
    try {
      await move.mutateAsync({ id, newParentId });
      pushToast({ title: 'Folder moved', tone: 'success' });
    } catch (error) {
      pushToast({ title: 'Move failed', message: (error as Error).message, tone: 'error' });
    }
  };

  const reorder = async (folder: Folder, direction: -1 | 1) => {
    const siblings = children.get(folder.parentId ?? null) ?? [];
    const index = siblings.findIndex((candidate) => candidate.id === folder.id);
    const target = siblings[index + direction];
    if (!target) return;
    try {
      await patch.mutateAsync({ id: folder.id, sortOrder: target.sortOrder });
      await patch.mutateAsync({ id: target.id, sortOrder: folder.sortOrder });
    } catch (error) {
      pushToast({ title: 'Reorder failed', message: (error as Error).message, tone: 'error' });
    }
  };

  const renderNode = (folder: Folder, depth: number) => {
    const kids = children.get(folder.id) ?? [];
    const open = expanded.has(folder.id);
    const isActive = activeId === folder.id;
    return (
      <li key={folder.id}>
        <div
          className={`group relative flex items-center gap-1 rounded-md py-1 pr-1 transition-colors ${
            isActive
              ? 'bg-accent/10 font-semibold text-accent before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-accent'
              : 'text-muted hover:bg-raised hover:text-text'
          } ${dragOverId === folder.id ? 'scale-[1.01] border border-accent bg-accent/10' : 'border border-transparent'}`}
          style={{ paddingLeft: 4 + depth * 16 }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOverId(folder.id);
          }}
          onDragLeave={() => setDragOverId(null)}
          onDrop={(event) => {
            event.preventDefault();
            const dragged = event.dataTransfer.getData('text/folder-id');
            setDragOverId(null);
            if (dragged) void performMove(dragged, folder.id);
          }}
        >
          <button
            type="button"
            aria-label={open ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
            onClick={() => toggle(folder.id)}
            className={`rounded p-0.5 ${kids.length === 0 ? 'invisible' : ''}`}
          >
            <ChevronRight size={13} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
          </button>
          {renamingId === folder.id ? (
            <Input
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              onBlur={() => void submitRename(folder)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submitRename(folder);
                if (event.key === 'Escape') setRenamingId(null);
              }}
              className="h-7 flex-1 py-0 text-[13px]"
              aria-label="Folder name"
            />
          ) : (
            <Link
              to={`/folder/${folder.id}`}
              draggable
              onDragStart={(event) => event.dataTransfer.setData('text/folder-id', folder.id)}
              onKeyDown={(event) => {
                if (event.key === 'F2') {
                  event.preventDefault();
                  setRenamingId(folder.id);
                  setRenameValue(folder.name);
                }
                if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))
                  void reorder(folder, event.key === 'ArrowUp' ? -1 : 1);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 text-[13px]"
            >
              <span aria-hidden="true">{folder.emoji ?? folder.color ? <FolderIcon size={14} style={{ color: folder.color ?? undefined }} /> : <FolderIcon size={14} />}</span>
              <span className="truncate">{folder.name}</span>
              <span className="ml-auto font-mono text-[10px] text-muted/70">{folder.itemCount}</span>
            </Link>
          )}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label={`Actions for ${folder.name}`}
                className="rounded p-1 opacity-0 hover:bg-raised group-hover:opacity-100 focus:opacity-100"
              >
                <MoreHorizontal size={14} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="start"
                sideOffset={4}
                className="z-[60] min-w-[190px] rounded-[var(--radius-control)] border border-border bg-raised p-1 shadow-2xl"
              >
                <DropdownMenu.Item
                  className="menu-item"
                  onSelect={() => setCreatingUnder(folder.id)}
                >
                  <FolderPlus size={14} /> New subfolder
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="menu-item"
                  onSelect={() => {
                    setRenamingId(folder.id);
                    setRenameValue(folder.name);
                  }}
                >
                  <Pencil size={14} /> Rename (F2)
                </DropdownMenu.Item>
                <DropdownMenu.Sub>
                  <DropdownMenu.SubTrigger className="menu-item">
                    <FolderIcon size={14} /> Move to…
                    <ChevronRight size={12} className="ml-auto" />
                  </DropdownMenu.SubTrigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.SubContent className="z-[60] min-w-[200px] rounded-[var(--radius-control)] border border-border bg-raised p-1 shadow-2xl">
                      <DropdownMenu.Item className="menu-item" onSelect={() => void performMove(folder.id, null)}>
                        Library root
                      </DropdownMenu.Item>
                      {folders
                        .filter((candidate) => candidate.id !== folder.id)
                        .map((candidate) => (
                          <DropdownMenu.Item
                            key={candidate.id}
                            className="menu-item"
                            onSelect={() => void performMove(folder.id, candidate.id)}
                          >
                            {candidate.path}
                          </DropdownMenu.Item>
                        ))}
                    </DropdownMenu.SubContent>
                  </DropdownMenu.Portal>
                </DropdownMenu.Sub>
                <DropdownMenu.Item
                  className="menu-item text-danger"
                  onSelect={() => setDeletingId(folder.id)}
                >
                  <Trash2 size={14} /> Delete folder
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
        {creatingUnder === folder.id ? (
          <div className="flex gap-1 py-1" style={{ paddingLeft: 20 + depth * 16 }}>
            <Input
              autoFocus
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submitCreate(folder.id);
                if (event.key === 'Escape') setCreatingUnder(undefined);
              }}
              placeholder="Subfolder name"
              className="h-7 py-0 text-[13px]"
              aria-label="New subfolder name"
            />
          </div>
        ) : null}
        {open && kids.length > 0 ? <ul>{kids.map((child) => renderNode(child, depth + 1))}</ul> : null}
      </li>
    );
  };

  return (
    <div
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        const dragged = event.dataTransfer.getData('text/folder-id');
        if (dragged && (event.target as HTMLElement).tagName !== 'A') void performMove(dragged, null);
      }}
    >
      <div className="mb-1 flex items-center justify-between px-2">
        <span className="mono-label">Folders</span>
        <button
          type="button"
          aria-label="Create folder"
          onClick={() => {
            setCreatingUnder(null);
            setNewName('');
          }}
          className="rounded p-1 text-muted hover:bg-raised hover:text-accent"
        >
          <FolderPlus size={15} />
        </button>
      </div>
      {creatingUnder === null ? (
        <div className="px-2 pb-2">
          <Input
            autoFocus
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submitCreate(null);
              if (event.key === 'Escape') setCreatingUnder(undefined);
            }}
            placeholder="New folder name"
            className="h-8 py-0 text-[13px]"
            aria-label="New folder name"
          />
        </div>
      ) : null}
      {isLoading ? <p className="px-3 py-2 text-[12px] text-muted">Loading folders…</p> : null}
      {isError ? <p className="px-3 py-2 text-[12px] text-danger">Could not load folders.</p> : null}
      <ul className="space-y-0.5" role="tree" aria-label="Folder tree">
        {(children.get(null) ?? []).map((folder) => renderNode(folder, 0))}
      </ul>
      {folders.length === 0 && !isLoading ? (
        <p className="px-3 py-2 text-[12px] text-muted">No folders yet. Create your first one.</p>
      ) : null}
      <ConfirmDialog
        open={Boolean(deletingId)}
        onOpenChange={(open) => !open && setDeletingId(null)}
        title="Move this folder to Trash?"
        description="The folder and its references move to Trash — nothing is deleted yet. Undo from the toast or restore it in Settings."
        confirmLabel="Move to Trash"
        danger
        onConfirm={async () => {
          if (!deletingId) return;
          const folder = folders.find((candidate) => candidate.id === deletingId);
          await trashWithUndo({
            kind: 'folder',
            id: deletingId,
            label: folder?.name ?? 'folder',
            remove: () => api.deleteFolder(deletingId),
          });
        }}
      />
    </div>
  );
}

