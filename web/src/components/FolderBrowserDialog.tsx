import { ArrowUp, Folder, FolderPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { Button } from './ui/Button.js';
import { Dialog } from './ui/Dialog.js';
import { Input } from './ui/Input.js';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPath?: string;
  onSelect: (path: string) => void;
}

interface Listing {
  path: string;
  entries: Array<{ name: string; path: string }>;
  roots: string[];
}

function parentOf(value: string): string {
  const cleaned = value.replace(/[\\/]+$/, '');
  const index = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  if (index <= 0) return /^[A-Za-z]:/.test(cleaned) ? `${cleaned.slice(0, 2)}\\` : '/';
  return cleaned.slice(0, index);
}

/** In-app folder browser — always appears, unlike an OS dialog that can hide. */
export function FolderBrowserDialog({ open, onOpenChange, initialPath, onSelect }: Props) {
  const [current, setCurrent] = useState('');
  const [draft, setDraft] = useState('');
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  const load = async (folder?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.browseFolders(folder);
      setListing(result);
      setCurrent(result.path);
      setDraft(result.path);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load(initialPath || undefined);
  }, [open, initialPath]);

  const choose = () => {
    if (!current) return;
    onSelect(current);
    onOpenChange(false);
  };

  const create = async () => {
    if (!newName.trim()) return;
    try {
      const result = await api.makeFolder(current, newName.trim());
      setNewName('');
      await load(result.path);
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Choose a storage folder"
      description="Browse this machine, then choose a folder. Your library and all future uploads will be stored there."
      width="max-w-[680px]"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" size="sm" disabled={loading || Boolean(error) || !current} onClick={choose}>
            Use this folder
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') void load(draft); }}
            aria-label="Folder path"
            className="min-w-0 flex-1 font-mono text-[12px]"
          />
          <Button size="sm" variant="secondary" disabled={loading} onClick={() => void load(draft)}>Go</Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || !current}
            onClick={() => void load(parentOf(current))}
            aria-label="Go to parent folder"
          >
            <ArrowUp size={15} />
          </Button>
        </div>
        {listing?.roots.length ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mono-label mr-1">Drives</span>
            {listing.roots.map((root) => (
              <button
                key={root}
                type="button"
                onClick={() => void load(root)}
                className="rounded-control border border-border bg-bg px-2 py-1 font-mono text-[11px] text-muted hover:border-accent hover:text-accent"
              >
                {root}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex gap-2">
          <Input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') void create(); }}
            placeholder="New folder name…"
            aria-label="New folder name"
            className="min-w-0 flex-1"
          />
          <Button size="sm" variant="secondary" disabled={!newName.trim() || loading} onClick={() => void create()}>
            <FolderPlus size={14} /> Create
          </Button>
        </div>
        {error ? <p role="alert" className="text-[12px] text-danger">{error}</p> : null}
        <div className="max-h-[320px] overflow-y-auto rounded-control border border-border bg-bg">
          {loading ? <p className="p-4 font-mono text-[12px] text-muted">Loading folders…</p> : null}
          {!loading && listing?.entries.length === 0 ? (
            <p className="p-4 font-mono text-[12px] text-muted">No subfolders here.</p>
          ) : null}
          {!loading
            ? listing?.entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => void load(entry.path)}
                  className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left font-mono text-[13px] text-text last:border-0 hover:bg-raised"
                >
                  <Folder size={15} className="shrink-0 text-accent" />
                  <span className="truncate">{entry.name}</span>
                </button>
              ))
            : null}
        </div>
        <p className="break-all font-mono text-[11px] text-muted">Current: {current || '…'}</p>
        <p className="text-[11px] text-muted">
          Choose a folder outside your current library. You can also type a full path and press Go.
        </p>
      </div>
    </Dialog>
  );
}
