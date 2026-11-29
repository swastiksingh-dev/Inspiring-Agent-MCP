import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { ItemSummary } from '../api/client.js';
import { useUiStore } from '../store.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { gridStagger } from '../motion/variants.js';
import { CardSkeletonGrid } from './ui/Skeleton.js';
import { EmptyState } from './ui/EmptyState.js';
import { Button } from './ui/Button.js';
import { ItemCard } from './ItemCard.js';

interface Props {
  items: ItemSummary[];
  loading?: boolean;
  onOpen: (item: ItemSummary) => void;
  onUpload?: () => void;
  emptyTitle?: string;
  emptyMessage?: string;
}

/** Above this many items we window the DOM instead of mounting every card. */
const VIRTUAL_THRESHOLD = 200;
const ROW_HEIGHT = 320;

export function ItemGrid({
  items,
  loading,
  onOpen,
  onUpload,
  emptyTitle = 'Your taste library is empty',
  emptyMessage = 'Upload a reference or create a folder to start teaching your agent your taste.',
}: Props) {
  const mode = useUiStore((state) => state.viewMode);
  const reduced = useMotionPreference();
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(720);
  const [width, setWidth] = useState(1200);
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualise = items.length > VIRTUAL_THRESHOLD;

  // Measure only the windowed container; small grids stay in normal document flow.
  useEffect(() => {
    if (!virtualise) return;
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setViewport(rect.height);
      setWidth(rect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [virtualise, mode]);

  if (loading) return <CardSkeletonGrid />;
  if (items.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        message={emptyMessage}
        action={onUpload ? <Button variant="primary" onClick={onUpload}>Upload a reference</Button> : undefined}
      />
    );
  }

  if (mode === 'list') {
    const ROW = 76;
    const windowed = items.length > 500;
    const start = windowed ? Math.max(0, Math.floor(scrollTop / ROW) - 4) : 0;
    const end = windowed
      ? Math.min(items.length, start + Math.ceil(viewport / ROW) + 8)
      : items.length;
    return (
      <div
        data-testid="item-grid"
        className="h-[calc(100vh-240px)] min-h-[400px] overflow-y-auto"
        onScroll={(event) => {
          setScrollTop(event.currentTarget.scrollTop);
          setViewport(event.currentTarget.clientHeight);
        }}
        role="list"
        aria-label="Library items"
      >
        {windowed ? (
          <div style={{ height: items.length * ROW, position: 'relative' }}>
            <div style={{ transform: `translateY(${start * ROW}px)` }}>
              {items.slice(start, end).map((item) => (
                <ListRow key={item.id} item={item} onOpen={onOpen} />
              ))}
            </div>
          </div>
        ) : (
          items.map((item) => <ListRow key={item.id} item={item} onOpen={onOpen} />)
        )}
      </div>
    );
  }

  const gridClass =
    mode === 'masonry'
      ? 'columns-2 gap-3 md:columns-3 lg:columns-4 2xl:columns-5 [&>article]:mb-3'
      : 'grid grid-cols-2 items-start gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6';

  if (virtualise) {
    const columns = width < 640 ? 2 : width < 1024 ? 3 : width < 1536 ? 4 : 6;
    const firstRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 2);
    const rowCount = Math.ceil(viewport / ROW_HEIGHT) + 4;
    const start = firstRow * columns;
    const end = Math.min(items.length, (firstRow + rowCount) * columns);
    const spaceBefore = firstRow * ROW_HEIGHT;
    const spaceAfter = Math.max(0, Math.ceil((items.length - end) / columns) * ROW_HEIGHT);
    return (
      <div
        ref={scrollRef}
        data-testid="item-grid"
        role="region"
        aria-label="Library items"
        className="h-[calc(100vh-240px)] min-h-[400px] overflow-y-auto"
        onScroll={(event) => {
          setScrollTop(event.currentTarget.scrollTop);
          setViewport(event.currentTarget.clientHeight);
        }}
      >
        <div style={{ height: spaceBefore }} aria-hidden="true" />
        <motion.div variants={gridStagger} initial={false} animate="visible" className={gridClass}>
          {items.slice(start, end).map((item) => (
            <ItemCard key={item.id} item={item} onOpen={onOpen} animate={false} />
          ))}
        </motion.div>
        <div style={{ height: spaceAfter }} aria-hidden="true" />
      </div>
    );
  }

  // Small libraries: keep the original layout and staggered entrance.
  return (
    <motion.div
      data-testid="item-grid"
      key={items.map((item) => item.id).join('|').slice(0, 120)}
      variants={gridStagger}
      initial={reduced ? false : 'hidden'}
      animate="visible"
      className={gridClass}
    >
      {items.map((item, index) => (
        <ItemCard key={item.id} item={item} onOpen={onOpen} animate={index < 12} />
      ))}
    </motion.div>
  );
}

function ListRow({ item, onOpen }: { item: ItemSummary; onOpen: (item: ItemSummary) => void }) {
  return (
    <div
      role="listitem"
      className="flex h-[72px] items-center gap-4 border-b border-border px-2 hover:bg-raised"
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="flex min-w-0 flex-1 items-center gap-4 text-left"
      >
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted">{item.type}</span>
        <span className="truncate font-mono text-sm text-text">{item.title}</span>
      </button>
      <span className="hidden font-mono text-[12px] text-muted sm:block">{item.tags.join(', ')}</span>
      <span className="font-mono text-[11px] text-muted">
        {new Date(item.createdAt).toLocaleDateString()}
      </span>
    </div>
  );
}
