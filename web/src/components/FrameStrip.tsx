import { motion } from 'framer-motion';
import type { ItemDetail } from '../api/client.js';
import { fileUrl } from '../assets.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { framePop } from '../motion/variants.js';

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function FrameStrip({ item, onSeek }: { item: ItemDetail; onSeek: (seconds: number) => void }) {
  const reduced = useMotionPreference();
  const frames = item.frames ?? [];
  const scenes = (item.analysis as { sceneTimestamps?: number[] } | null)?.sceneTimestamps ?? [];
  const duration = item.durationSec ?? 0;

  if (frames.length === 0 && scenes.length === 0) return null;

  return (
    <section className="mt-4" aria-label="Key frames">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="mono-label">Key frames · click to seek</h2>
        <span className="font-mono text-[11px] text-muted">{frames.length} frame(s)</span>
      </div>
      {frames.length > 0 ? (
        <motion.div
          variants={framePop}
          initial={reduced ? false : 'hidden'}
          animate="visible"
          className="flex gap-2 overflow-x-auto pb-2"
        >
          {frames.map((frame) => (
            <button
              key={frame.index}
              type="button"
              onClick={() => onSeek(frame.timestampSec)}
              aria-label={`Seek to ${formatTime(frame.timestampSec)}${frame.isSceneCut ? ' (scene cut)' : ''}`}
              className="group relative w-[120px] shrink-0 overflow-hidden rounded-thumb border border-border bg-raised hover:border-accent"
            >
              <img
                src={fileUrl(frame.filePath, item.updatedAt)}
                alt=""
                className="aspect-video w-full object-cover"
                loading="lazy"
                onError={(event) => {
                  // A moved/legacy item can still point at a stale frame path.
                  // Keep the clickable timestamp instead of a broken image.
                  event.currentTarget.style.visibility = 'hidden';
                }}
              />
              <span className="absolute bottom-0 left-0 right-0 bg-bg/85 px-1.5 py-0.5 text-left font-mono text-[10px] text-text">
                {formatTime(frame.timestampSec)}
              </span>
              {frame.isSceneCut ? (
                <span className="absolute right-1 top-1 rounded bg-accent px-1 font-mono text-[9px] text-bg">CUT</span>
              ) : null}
            </button>
          ))}
        </motion.div>
      ) : null}
      {duration > 0 ? (
        <div className="mt-3">
          <div className="relative h-2 w-full rounded-full bg-raised" aria-label="Scene timeline">
            <div className="h-full w-full rounded-full bg-gradient-to-r from-accent-2/40 to-accent/60 opacity-40" />
            {scenes.map((timestamp, index) => (
              <span
                key={index}
                title={`Scene cut at ${formatTime(timestamp)}`}
                className="absolute top-0 h-2 w-0.5 bg-accent"
                style={{ left: `${Math.min(100, (timestamp / duration) * 100)}%` }}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[10px] text-muted">
            <span>0:00</span><span>{formatTime(duration)}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
