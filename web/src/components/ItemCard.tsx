import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Bot, FileText, Film, Image as ImageIcon, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type ItemSummary } from '../api/client.js';
import { useSettings } from '../api/hooks.js';
import { fileUrl } from '../assets.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { card } from '../motion/variants.js';
import { Badge, Chip } from './ui/Chips.js';
import { Stars } from './ui/Stars.js';
import { Thumb } from './ui/Thumb.js';
import { PlatformBadge } from './ui/PlatformBadge.js';

const ICON = {
  video: Film,
  image: ImageIcon,
  gif: ImageIcon,
  pdf: FileText,
  note: FileText,
  link: Link2,
} as const;

interface Props {
  item: ItemSummary;
  onOpen: (item: ItemSummary) => void;
  animate?: boolean;
}

export function ItemCard({ item, onOpen, animate = true }: Props) {
  const reduced = useMotionPreference();
  const settings = useSettings();
  const [hovering, setHovering] = useState(false);
  const [frame, setFrame] = useState(0);
  const Icon = ICON[item.type];
  const thumb = fileUrl(item.thumbnailPath, item.updatedAt);

  const detail = useQuery({
    queryKey: ['hover-frames', item.id],
    queryFn: () => api.getItem(item.id),
    enabled: hovering && item.type === 'video' && !reduced,
    staleTime: 60_000,
  });
  const frames = detail.data?.frames ?? [];

  useEffect(() => {
    if (!hovering || frames.length < 2) return;
    const timer = window.setInterval(() => setFrame((value) => (value + 1) % frames.length), 250);
    return () => window.clearInterval(timer);
  }, [hovering, frames.length]);

  const scrubbing = hovering && !reduced && frames.length > 1;
  const preview = scrubbing
    ? fileUrl(frames[frame]?.filePath, item.updatedAt) ?? thumb
    : thumb;
  const showThumb = Boolean(preview) && item.analysisStatus === 'done';

  return (
    <motion.article
      variants={animate ? card : undefined}
      initial={animate && !reduced ? 'hidden' : false}
      animate="visible"
      whileHover={!reduced ? 'hover' : undefined}
      className="group relative break-inside-avoid overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface p-2.5"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => {
        setHovering(false);
        setFrame(0);
      }}
    >
      <div>
        <motion.button
          type="button"
          layoutId={`item-thumb-${item.id}`}
          onClick={() => onOpen(item)}
          className="relative block w-full overflow-hidden rounded-[var(--radius-thumb)] bg-raised"
          aria-label={`Open ${item.title}`}
        >
          <div className="relative aspect-video w-full">
            {showThumb ? (
              <Thumb
                key={preview}
                path={scrubbing ? frames[frame]?.filePath : item.thumbnailPath}
                version={item.updatedAt}
                alt={item.title}
                fallbackLabel={item.type}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-raised to-bg text-muted">
                <Icon size={28} strokeWidth={1.4} />
              </div>
            )}
            <span className="absolute left-2 top-2 z-10 flex items-center gap-1.5">
              {item.sourceUrl ? (
                <span className="rounded bg-bg/85 p-0.5 shadow">
                  <PlatformBadge url={item.sourceUrl} />
                </span>
              ) : null}
              {item.createdBy === 'agent' && !settings.data?.hideAgentBadge ? (
                <span className="flex items-center gap-1 rounded bg-accent-2/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-bg">
                  <Bot size={11} /> agent
                </span>
              ) : null}
            </span>
            {(item.analysisStatus === 'pending' || item.analysisStatus === 'running') && (
              <div className="absolute inset-0 flex items-end">
                <div className="iam-shimmer absolute inset-0" />
                <span className="relative z-10 m-2 rounded bg-bg/80 px-2 py-1 font-mono text-[11px] uppercase tracking-wider text-accent">
                  Analysing…
                </span>
              </div>
            )}
            {item.analysisStatus === 'failed' && (
              <span className="absolute left-2 top-2 rounded bg-danger/90 px-2 py-0.5 font-mono text-[10px] uppercase text-bg">
                Analysis failed
              </span>
            )}
            {scrubbing ? (
              <span className="absolute right-2 top-2 rounded bg-bg/80 px-1.5 py-0.5 font-mono text-[10px] text-accent">
                PREVIEW
              </span>
            ) : null}
          </div>
        </motion.button>
        {/* Fixed-height meta block keeps every card the same shape in masonry. */}
        <div className="flex h-[136px] flex-col px-1 pb-1 pt-3">
          <button
            type="button"
            onClick={() => onOpen(item)}
            title={item.title}
            className="line-clamp-2 block min-h-[40px] w-full text-left font-mono text-[13px] font-semibold leading-5 text-text hover:text-accent"
          >
            {item.title}
          </button>
          <div className="mt-1 flex h-4 items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted">
              <Icon size={12} /> {item.type}
              {item.durationSec ? ` · ${Math.round(item.durationSec)}s` : ''}
            </span>
            <Stars value={item.rating} readOnly size={12} />
          </div>
          <div className="mt-2 flex h-[22px] items-center gap-1 overflow-hidden">
            {item.tags.length > 0 ? (
              <>
                {item.tags.slice(0, 2).map((tag) => <Chip key={tag}>{tag}</Chip>)}
                {item.tags.length > 2 ? <Badge tone="accent">+{item.tags.length - 2}</Badge> : null}
              </>
            ) : null}
          </div>
          <p className="mt-1 line-clamp-2 min-h-[36px] text-[12px] leading-[18px] text-muted">
            {item.description || ''}
          </p>
        </div>
      </div>
    </motion.article>
  );
}
