import { motion } from 'framer-motion';
import { ExternalLink, FileText, Link2 } from 'lucide-react';
import type { RefObject } from 'react';
import type { ItemDetail } from '../api/client.js';
import { fileUrl } from '../assets.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { Markdown } from './Markdown.js';

interface Props {
  item: ItemDetail;
  videoRef?: RefObject<HTMLVideoElement | null>;
}

export function Preview({ item, videoRef }: Props) {
  const reduced = useMotionPreference();
  const thumb = fileUrl(item.thumbnailPath, item.updatedAt);
  const original = fileUrl(item.filePath, item.updatedAt);

  return (
    <motion.div
      layoutId={reduced ? undefined : `item-thumb-${item.id}`}
      className="overflow-hidden rounded-card border border-border bg-bg"
    >
      {item.type === 'video' && original ? (
        <div className="relative aspect-video">
          <video ref={videoRef} controls poster={thumb} preload="metadata" className="h-full w-full" aria-label={item.title}>
            <source src={original} />
            Your browser does not support video playback.
          </video>
        </div>
      ) : item.type === 'image' || item.type === 'gif' ? (
        <div className="flex min-h-[280px] items-center justify-center bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.03),transparent_60%)] p-4">
          {original ? (
            <img src={original} alt={item.title} className="max-h-[70vh] max-w-full object-contain" />
          ) : (
            <span className="text-muted">Preview unavailable</span>
          )}
        </div>
      ) : item.type === 'note' ? (
        <div className="min-h-[280px] p-6">
          <Markdown source={item.description || '_No note content._'} />
        </div>
      ) : item.type === 'link' ? (
        <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 p-6 text-center">
          <Link2 size={40} className="text-accent-2" />
          <p className="font-mono text-sm text-text">Saved link</p>
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-accent-2 underline">
              {item.sourceUrl} <ExternalLink size={13} />
            </a>
          ) : null}
          <p className="max-w-sm text-[13px] text-muted">Downloading ships later — upload the file for analysis now.</p>
        </div>
      ) : (
        <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 p-6">
          {thumb ? <img src={thumb} alt={item.title} className="max-h-[50vh] object-contain" /> : <FileText size={40} className="text-muted" />}
          <p className="font-mono text-[13px] text-muted">
            {item.type === 'pdf'
              ? `PDF · ${String((item.analysis as { pageCount?: number } | null)?.pageCount ?? '?')} page(s)`
              : 'Preview unavailable'}
          </p>
        </div>
      )}
    </motion.div>
  );
}
