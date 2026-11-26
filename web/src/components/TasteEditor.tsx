import { useQueries } from '@tanstack/react-query';
import { Check, ChevronDown, Eye, Pencil, Save } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, type Folder } from '../api/client.js';
import { keys, useBreadcrumbs, useSaveTaste, useTaste } from '../api/hooks.js';
import { Markdown } from './Markdown.js';
import { Tabs, TabPanel } from './ui/Tabs.js';

export function TasteEditor({ folder }: { folder: Folder }) {
  const taste = useTaste(folder.id);
  const save = useSaveTaste(folder.id);
  const [draft, setDraft] = useState('');
  const [tab, setTab] = useState('edit');
  const [showInherited, setShowInherited] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setDraft(taste.data?.content ?? '');
    setSavedAt(taste.data?.updatedAt ? new Date(taste.data.updatedAt) : null);
  }, [taste.data]);

  const scheduleSave = (content: string) => {
    setDraft(content);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void save.mutateAsync(content).then((result) => setSavedAt(new Date(result.updatedAt)));
    }, 700);
  };

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const dirty = draft !== (taste.data?.content ?? '');

  return (
    <section aria-label="Taste profile editor" className="flex h-full flex-col">
      <Tabs
        value={tab}
        onValueChange={setTab}
        tabs={[
          { value: 'edit', label: 'Edit', icon: <Pencil size={12} /> },
          { value: 'preview', label: 'Preview', icon: <Eye size={12} /> },
        ]}
      >
        <div className="mb-3 mt-3 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
            {save.isPending ? (
              <><Save size={12} className="animate-pulse text-accent" /> Saving…</>
            ) : dirty ? (
              <><Save size={12} className="text-warning" /> Unsaved changes</>
            ) : (
              <><Check size={12} className="text-success" /> Last saved {savedAt?.toLocaleTimeString() ?? 'just now'}</>
            )}
          </span>
        </div>
        <TabPanel value="edit" className="min-h-0 flex-1">
          <textarea
            data-testid="taste-editor"
            aria-label={`Taste profile for ${folder.name}`}
            value={draft}
            onChange={(event) => scheduleSave(event.target.value)}
            spellCheck={false}
            className="h-full min-h-[360px] w-full resize-y rounded-[var(--radius-control)] border border-border bg-bg p-3 font-mono text-[13px] leading-6 text-text focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </TabPanel>
        <TabPanel value="preview" className="min-h-0 flex-1 overflow-y-auto">
          {draft.trim() ? (
            <Markdown source={draft} className="min-h-[360px] rounded-[var(--radius-control)] border border-border bg-bg p-4" />
          ) : (
            <p className="rounded-control border border-dashed border-border p-6 text-sm text-muted">
              Tell your agent what you like here.
            </p>
          )}
        </TabPanel>
      </Tabs>

      <div className="mt-4 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setShowInherited((value) => !value)}
          aria-expanded={showInherited}
          className="flex w-full items-center justify-between text-left font-mono text-[12px] text-muted hover:text-text"
        >
          <span>Inherited taste (root → folder)</span>
          <ChevronDown size={14} className={`transition-transform ${showInherited ? 'rotate-180' : ''}`} />
        </button>
        {showInherited ? <InheritedTaste folder={folder} /> : null}
      </div>
    </section>
  );
}

function InheritedTaste({ folder }: { folder: Folder }) {
  const breadcrumbs = useBreadcrumbs(folder.id);
  const chain = breadcrumbs.data?.breadcrumbs ?? [];
  const queries = useQueries({
    queries: chain.map((ancestor) => ({
      queryKey: keys.taste(ancestor.id),
      queryFn: () => api.getTaste(ancestor.id),
    })),
  });
  return (
    <div className="mt-3 space-y-2">
      {queries.map((query, index) => (
        <div key={chain[index]?.id} className="rounded-control border border-border bg-bg p-3">
          <p className="mono-label mb-1 text-accent">
            {index === 0 ? 'ROOT' : 'PARENT'} · {chain[index]?.name}
          </p>
          <Markdown source={query.data?.content ?? '_No taste written yet._'} />
        </div>
      ))}
      <p className="text-[12px] leading-5 text-muted">
        The server merges root → parent → child taste when your agent calls{' '}
        <code className="font-mono text-accent">get_folder</code>. Edit each level from its own folder view.
      </p>
    </div>
  );
}
