import { motion } from 'framer-motion';
import { useState } from 'react';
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

  const visible = items.slice(0, 12);
  const rest = items.slice(12);

  if (mode === 'list') {
    const ROW = 76;
    const virtualise = items.length > 500;
    const start = virtualise ? Math.max(0, Math.floor(scrollTop / ROW) - 4) : 0;
    const end = virtualise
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
        {virtualise ? (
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

  if (mode === 'masonry') {
    return (
      <motion.div
        data-testid="item-grid"
        key={items.map((item) => item.id).join('|').slice(0, 120)}
        variants={gridStagger}
        initial={reduced ? false : 'hidden'}
        animate="visible"
        className="columns-2 gap-3 md:columns-3 lg:columns-4 2xl:columns-5 [&>article]:mb-3"
      >
        {items.map((item, index) => (
          <ItemCard key={item.id} item={item} onOpen={onOpen} animate={index < 12} />
        ))}
      </motion.div>
    );
  }

  return (
    <div data-testid="item-grid">
      <motion.div
        key={items.map((item) => item.id).join('|').slice(0, 120)}
        variants={gridStagger}
        initial={reduced ? false : 'hidden'}
        animate="visible"
        className="grid grid-cols-2 items-start gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6"
      >
        {visible.map((item) => (
          <ItemCard key={item.id} item={item} onOpen={onOpen} />
        ))}
      </motion.div>
      {rest.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 items-start gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {rest.map((item) => (
            <ItemCard key={item.id} item={item} onOpen={onOpen} animate={false} />
          ))}
        </div>
      ) : null}
    </div>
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
