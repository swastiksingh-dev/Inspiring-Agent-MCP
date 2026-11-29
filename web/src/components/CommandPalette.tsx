import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { CornerDownLeft, Folder, Image, Search, Sparkles, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFolders, useItems } from '../api/hooks.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { palette } from '../motion/variants.js';
import { useUiStore } from '../store.js';

interface Action {
  id: string;
  label: string;
  group: 'Actions' | 'Folders' | 'Items';
  icon: ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const open = useUiStore((state) => state.paletteOpen);
  const setOpen = useUiStore((state) => state.setPaletteOpen);
  const setUploadOpen = useUiStore((state) => state.setUploadOpen);
  const setAiPanelOpen = useUiStore((state) => state.setAiPanelOpen);
  const navigate = useNavigate();
  const reduced = useMotionPreference();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const folders = useFolders(undefined, 10);
  const items = useItems({ limit: 100 });

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<Action[]>(() => {
    const base: Action[] = [
      { id: 'ai', label: 'Ask the AI assistant', group: 'Actions', icon: <Sparkles size={15} />, run: () => setAiPanelOpen(true) },
      { id: 'upload', label: 'Upload references', group: 'Actions', icon: <Upload size={15} />, run: () => setUploadOpen(true) },
      { id: 'inbox', label: 'Go to Inbox', group: 'Actions', icon: <Sparkles size={15} />, run: () => navigate('/inbox') },
      { id: 'boards', label: 'Go to Moodboards', group: 'Actions', icon: <Image size={15} />, run: () => navigate('/moodboards') },
      { id: 'activity', label: 'Go to Activity', group: 'Actions', icon: <Sparkles size={15} />, run: () => navigate('/activity') },
      { id: 'settings', label: 'Go to Settings', group: 'Actions', icon: <Sparkles size={15} />, run: () => navigate('/settings') },
    ];
    const folderActions = (folders.data?.folders ?? []).map((folder) => ({
      id: `folder-${folder.id}`,
      label: folder.path,
      group: 'Folders' as const,
      icon: <Folder size={15} />,
      run: () => navigate(`/folder/${folder.id}`),
    }));
    const itemActions = (items.data?.items ?? []).map((item) => ({
      id: `item-${item.id}`,
      label: item.title,
      group: 'Items' as const,
      icon: <Image size={15} />,
      run: () => navigate(`/item/${item.id}`),
    }));
    return [...base, ...folderActions, ...itemActions];
  }, [folders.data?.folders, items.data?.items, navigate, setUploadOpen, setAiPanelOpen]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = needle
      ? actions.filter((action) => action.label.toLowerCase().includes(needle))
      : actions;
    return all.slice(0, 60);
  }, [actions, query]);

  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    optionRefs.current.length = filtered.length;
    optionRefs.current[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, filtered.length]);

  const run = (action: Action | undefined) => {
    if (!action) return;
    action.run();
    setOpen(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm" />
        <Dialog.Content asChild>
        <motion.div
          variants={palette}
          initial={reduced ? false : 'hidden'}
          animate="visible"
          exit="exit"
          className="fixed left-1/2 top-[10vh] z-[81] w-[560px] max-w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-[var(--radius-dialog)] border border-border bg-raised shadow-2xl"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search size={17} className="text-muted" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActive((value) => Math.min(value + 1, filtered.length - 1));
                }
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActive((value) => Math.max(value - 1, 0));
                }
                if (event.key === 'Enter') {
                  event.preventDefault();
                  run(filtered[active]);
                }
              }}
              placeholder="Search folders, items, actions…"
              aria-label="Command palette search"
              aria-activedescendant={filtered[active] ? `palette-option-${active}` : undefined}
              className="h-14 flex-1 bg-transparent text-sm text-text placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-raised"
            />
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">ESC</kbd>
          </div>
          <div className="max-h-[360px] overflow-y-auto p-2" role="listbox" aria-label="Commands">
            {filtered.map((action, index) => (
              <button
                key={action.id}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                id={`palette-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(action)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm ${
                  index === active ? 'bg-accent/12 text-text' : 'text-muted hover:bg-surface'
                }`}
              >
                <span className={index === active ? 'text-accent' : ''}>{action.icon}</span>
                <span className="flex-1 truncate">{action.label}</span>
                <span className="mono-label">{action.group}</span>
                {index === active ? <CornerDownLeft size={13} className="text-accent" /> : null}
              </button>
            ))}
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted">No matches. Try a folder or item name.</p>
            ) : null}
          </div>
        </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
