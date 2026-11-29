import { ArrowDownUp, Check, Inbox, LayoutGrid, List, Menu, Search, SlidersHorizontal, Sparkles, Upload } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInbox } from '../api/hooks.js';
import { useUiStore } from '../store.js';
import { Button } from './ui/Button.js';
import { focusRing } from './ui/Input.js';
import { Tooltip } from './ui/Tooltip.js';

const TYPES = ['video', 'image', 'gif', 'pdf', 'note', 'link'] as const;
const SORT_ORDER = ['newest', 'rating', 'mostUsed', 'agentFirst'] as const;
const SORT_LABEL: Record<(typeof SORT_ORDER)[number], string> = {
  newest: 'Newest',
  rating: 'Rating',
  mostUsed: 'Most used',
  agentFirst: 'Agent first',
};

export function Topbar({ folderId }: { folderId?: string }) {
  const navigate = useNavigate();
  const inbox = useInbox();
  const [draft, setDraft] = useState('');
  const searchTerm = useUiStore((state) => state.searchTerm);
  const setSearchTerm = useUiStore((state) => state.setSearchTerm);
  const filterType = useUiStore((state) => state.filterType);
  const setFilterType = useUiStore((state) => state.setFilterType);
  const minRating = useUiStore((state) => state.minRating);
  const setMinRating = useUiStore((state) => state.setMinRating);
  const filterTag = useUiStore((state) => state.filterTag);
  const setFilterTag = useUiStore((state) => state.setFilterTag);
  const sortBy = useUiStore((state) => state.sortBy);
  const setSortBy = useUiStore((state) => state.setSortBy);
  const createdByFilter = useUiStore((state) => state.createdByFilter);
  const setCreatedByFilter = useUiStore((state) => state.setCreatedByFilter);
  const clearFilters = useUiStore((state) => state.clearFilters);
  const viewMode = useUiStore((state) => state.viewMode);
  const setViewMode = useUiStore((state) => state.setViewMode);
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const setUploadOpen = useUiStore((state) => state.setUploadOpen);
  const setAiPanelOpen = useUiStore((state) => state.setAiPanelOpen);
  const [showFilters, setShowFilters] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  // The search box reflects a hydrated `?q=` value as well as typed submissions.
  useEffect(() => {
    setDraft(searchTerm);
  }, [searchTerm]);

  useEffect(() => {
    if (!showFilters) return;
    const onPointerDown = (event: PointerEvent) => {
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) setShowFilters(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowFilters(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showFilters]);

  const filtersActive = Boolean(filterType || minRating || filterTag || createdByFilter || sortBy !== 'newest');

  const submit = (value: string) => {
    setSearchTerm(value);
    navigate(value ? `/?q=${encodeURIComponent(value)}` : '/');
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-bg/95 px-3 backdrop-blur md:px-5">
      <button
        type="button"
        aria-label="Open navigation"
        onClick={() => setDrawerOpen(true)}
        className="rounded p-2 text-muted hover:bg-raised hover:text-text lg:hidden"
      >
        <Menu size={19} />
      </button>

      <div className="relative min-w-0 flex-1 md:max-w-md">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          data-search-input
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit(draft);
            if (event.key === 'Escape') {
              setDraft('');
              setSearchTerm('');
              event.currentTarget.blur();
            }
          }}
          placeholder="Search your library…"
          aria-label="Search library"
          className={`h-9 w-full rounded-[var(--radius-control)] border border-border bg-surface pl-9 pr-12 text-sm text-text placeholder:text-muted ${focusRing}`}
        />
        <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-raised px-1.5 py-0.5 font-mono text-[10px] text-muted md:block">
          /
        </kbd>
      </div>

      <div className="hidden items-center gap-1 xl:flex">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Sort by: ${SORT_LABEL[sortBy]}`}
              title={`Sort by: ${SORT_LABEL[sortBy]}`}
            >
              <ArrowDownUp size={16} className={sortBy !== 'newest' ? 'text-accent' : ''} />
              <span className="hidden font-mono text-[12px] 2xl:inline">{SORT_LABEL[sortBy]}</span>
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 min-w-[190px] rounded-[var(--radius-control)] border border-border bg-raised p-1 shadow-2xl"
            >
              <DropdownMenu.Label className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-wider text-muted">
                Sort by
              </DropdownMenu.Label>
              {SORT_ORDER.map((option) => (
                <DropdownMenu.Item
                  key={option}
                  onSelect={() => setSortBy(option)}
                  className="menu-item justify-between"
                >
                  {SORT_LABEL[option]}
                  {sortBy === option ? <Check size={13} className="text-accent" /> : null}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <Tooltip label="Toggle filters">
          <Button
            variant={filtersActive ? 'secondary' : 'ghost'}
            size="sm"
            iconOnly
            aria-label="Toggle filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal size={16} className={filtersActive ? 'text-accent' : ''} />
          </Button>
        </Tooltip>
        <Tooltip label="Grid / masonry">
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label={`View mode: ${viewMode}`}
            onClick={() =>
              setViewMode(
                viewMode === 'grid' ? 'list' : viewMode === 'list' ? 'masonry' : 'grid',
              )
            }
          >
            {viewMode === 'list' ? <List size={16} /> : <LayoutGrid size={16} />}
          </Button>
        </Tooltip>
      </div>

      <Button
        variant="primary"
        size="sm"
        onClick={() => setUploadOpen(true, folderId ?? null)}
        className="ml-auto"
      >
        <Upload size={15} />
        <span className="hidden sm:inline">Upload</span>
      </Button>

      <Tooltip label="Ask your AI assistant">
        <button
          type="button"
          aria-label="Open AI assistant"
          onClick={() => setAiPanelOpen(true)}
          className="relative rounded-[var(--radius-control)] p-2 text-accent hover:bg-accent/10"
        >
          <Sparkles size={18} strokeWidth={1.8} />
          <span className="absolute inset-0 -z-10 rounded-[var(--radius-control)] bg-accent/5 blur-md iam-pulse-dot" aria-hidden="true" />
        </button>
      </Tooltip>

      <button
        type="button"
        aria-label={`Inbox${inbox.data?.total ? `, ${inbox.data.total} pending` : ''}`}
        onClick={() => navigate('/inbox')}
        className="relative rounded-[var(--radius-control)] p-2 text-muted hover:bg-raised hover:text-text"
      >
        <Inbox size={17} strokeWidth={1.8} />
        {(inbox.data?.total ?? 0) > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9px] font-bold text-bg">
            {inbox.data?.total}
          </span>
        ) : null}
      </button>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden rounded-[var(--radius-control)] border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-muted hover:text-text md:block"
        aria-label="Open command palette"
      >
        ⌘K
      </button>
      {searchTerm ? (
        <button
          type="button"
          onClick={() => {
            setSearchTerm('');
            setDraft('');
            navigate(folderId ? `/folder/${folderId}` : '/');
          }}
          className="rounded px-2 py-1 font-mono text-[11px] text-accent hover:underline"
        >
          clear
        </button>
      ) : null}

      {showFilters ? (
        <div
          ref={filterRef}
          className="fixed right-3 top-14 z-40 w-72 rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-2xl"
        >
          <p className="mono-label mb-2">Type</p>
          <div className="flex flex-wrap gap-1">
            {TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setFilterType(filterType === type ? null : type);
                  setShowFilters(false);
                }}
                className={`rounded-chip border px-2 py-1 font-mono text-[11px] uppercase ${
                  filterType === type ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
          <p className="mono-label mb-2 mt-4">Minimum rating</p>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((rating) => (
              <button
                key={rating}
                type="button"
                onClick={() => {
                  setMinRating(minRating === rating ? null : rating);
                  setShowFilters(false);
                }}
                className={`h-7 w-7 rounded font-mono text-[11px] ${
                  minRating === rating ? 'bg-accent text-bg' : 'bg-surface text-muted'
                }`}
              >
                {rating}
              </button>
            ))}
          </div>
          <p className="mono-label mb-2 mt-4">Source</p>
          <div className="flex gap-1">
            {[
              { value: null, label: 'All' },
              { value: 'user' as const, label: 'Mine' },
              { value: 'agent' as const, label: 'Agent saves' },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                onClick={() => {
                  setCreatedByFilter(option.value);
                  setShowFilters(false);
                }}
                className={`rounded-control px-2 py-1 font-mono text-[11px] ${
                  createdByFilter === option.value
                    ? 'bg-accent text-bg'
                    : 'bg-surface text-muted hover:text-text'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="mono-label mb-2 mt-4">Tag</p>
          <input
            value={filterTag}
            onChange={(event) => setFilterTag(event.target.value)}
            placeholder="tag name"
            aria-label="Filter by tag"
            className={`h-8 w-full rounded-[var(--radius-control)] border border-border bg-surface px-2 text-[13px] text-text ${focusRing}`}
          />
          <p className="mono-label mb-2 mt-4">Sort by</p>
          <div className="grid grid-cols-2 gap-1">
            {[
              { value: 'newest' as const, label: 'Newest' },
              { value: 'rating' as const, label: 'Rating' },
              { value: 'mostUsed' as const, label: 'Most used' },
              { value: 'agentFirst' as const, label: 'Agent first' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  setSortBy(option.value);
                  setShowFilters(false);
                }}
                className={`rounded-control px-2 py-1.5 text-left font-mono text-[11px] ${
                  sortBy === option.value
                    ? 'bg-accent/15 text-accent'
                    : 'bg-surface text-muted hover:text-text'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {filtersActive ? (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-3 font-mono text-[11px] uppercase tracking-wider text-accent"
            >
              Clear all filters
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
