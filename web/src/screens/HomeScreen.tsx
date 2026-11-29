import { ArrowRight, Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFolders, useItems, useSearch } from '../api/hooks.js';
import type { ItemSummary } from '../api/client.js';
import { ItemGrid } from '../components/ItemGrid.js';
import { Button } from '../components/ui/Button.js';
import { AsciiHero } from '../motion/AsciiHero.js';
import { useUiStore } from '../store.js';
import { motion } from 'framer-motion';
import { fadeUp } from '../motion/variants.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';

export function HomeScreen() {
  const navigate = useNavigate();
  const reduced = useMotionPreference();
  const [searchParams] = useSearchParams();
  const searchTerm = useUiStore((state) => state.searchTerm);
  const setSearchTerm = useUiStore((state) => state.setSearchTerm);
  const filterType = useUiStore((state) => state.filterType);
  const minRating = useUiStore((state) => state.minRating);
  const filterTag = useUiStore((state) => state.filterTag);
  const sortBy = useUiStore((state) => state.sortBy);
  const createdByFilter = useUiStore((state) => state.createdByFilter);
  const setUploadOpen = useUiStore((state) => state.setUploadOpen);

  // Deep links like /?q=launch hydrate the search state on load and refresh.
  useEffect(() => {
    const q = searchParams.get('q') ?? '';
    if (q !== searchTerm) setSearchTerm(q);
  }, [searchParams, searchTerm, setSearchTerm]);

  const params = {
    limit: 100,
    ...(filterType ? { type: filterType as 'video' } : {}),
    ...(minRating ? { minRating } : {}),
    ...(filterTag ? { tag: filterTag } : {}),
    ...(createdByFilter ? { createdBy: createdByFilter } : {}),
    sort: sortBy === 'agentFirst' ? ('newest' as const) : sortBy,
  };
  const itemsQuery = useItems(params);
  const searchQuery = useSearch({ ...params, q: searchTerm });
  const folders = useFolders(undefined, 10);
  const active = searchTerm ? searchQuery : itemsQuery;
  const rawItems = active.data?.items ?? [];
  const items =
    sortBy === 'agentFirst'
      ? [...rawItems].sort((a, b) => {
          const agentDiff = Number(b.createdBy === 'agent') - Number(a.createdBy === 'agent');
          return agentDiff || b.createdAt.localeCompare(a.createdAt);
        })
      : rawItems;

  const openItem = (item: ItemSummary) => navigate(`/item/${item.id}`);
  const stats = [
    { label: 'Folders', value: folders.data?.folders.length ?? 0 },
    { label: 'References', value: itemsQuery.data?.total ?? 0 },
    { label: 'Ready to use', value: items.filter((item) => item.analysisStatus === 'done').length },
  ];

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-24 pt-5 md:px-6 lg:pb-10">
      <motion.section
        variants={fadeUp}
        initial={reduced ? false : 'hidden'}
        animate="visible"
        className="relative mb-7 overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface"
      >
        <AsciiHero />
        <div className="relative z-10 flex flex-col gap-6 px-6 py-8 md:flex-row md:items-end md:justify-between md:px-9 md:py-10">
          <div>
            <p className="mono-label mb-3 flex items-center gap-2 text-accent">
              <Sparkles size={13} /> Your taste library
            </p>
            <h1 tabIndex={-1} className="font-mono text-[28px] font-bold leading-10 tracking-tight text-text outline-none md:text-[32px]">
              Give your AI agent taste.
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
              Collect references, write down why you like them, and let your agent pull them in.
            </p>
          </div>
          <div className="flex gap-6 md:gap-8">
            {stats.map((stat) => (
              <div key={stat.label}>
                <p className="font-mono text-2xl font-bold text-text">{stat.value}</p>
                <p className="mono-label mt-1">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-lg font-semibold text-text">
            {searchTerm ? `Results for “${searchTerm}”` : 'All references'}
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            {active.isLoading ? 'Loading…' : `${active.data?.total ?? items.length} item(s)`}
            {folders.data?.folders.length ? ` · ${folders.data.folders.length} folders` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate('/onboarding')}>
            Replay setup <ArrowRight size={14} />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setUploadOpen(true)}>
            Add reference
          </Button>
        </div>
      </div>

      {active.isError ? (
        <p role="alert" className="rounded-card border border-danger/30 bg-danger/5 p-4 text-sm text-danger">
          {(active.error as Error).message}
        </p>
      ) : null}
      <ItemGrid
        items={items}
        loading={active.isLoading}
        onOpen={openItem}
        onUpload={() => setUploadOpen(true)}
        emptyTitle="Your taste library is empty"
        emptyMessage="Upload a reference or replay setup to create your first folders."
      />
    </div>
  );
}
