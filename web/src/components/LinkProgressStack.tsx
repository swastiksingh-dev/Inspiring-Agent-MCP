import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, X } from 'lucide-react';
import { useUiStore } from '../store.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { floatUp } from '../motion/variants.js';

const SEGMENTS = 20;

/** Bottom-centre card showing how far a pasted link has downloaded. */
export function LinkProgressStack() {
  const downloads = useUiStore((state) => state.linkDownloads);
  const remove = useUiStore((state) => state.removeLinkDownload);
  const setUploadOpen = useUiStore((state) => state.setUploadOpen);
  const reduced = useMotionPreference();

  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-[70] w-[340px] max-w-[calc(100vw-32px)] -translate-x-1/2 lg:bottom-6">
      <AnimatePresence>
        {downloads.map((entry) => {
          const tone =
            entry.status === 'done'
              ? 'border-success/60 bg-surface'
              : entry.status === 'failed'
                ? 'border-danger/60 bg-surface'
                : 'border-accent/70 bg-raised';
          const filled = Math.round((Math.max(0, entry.percent) / 100) * SEGMENTS);
          return (
            <motion.div
              key={entry.jobId}
              variants={floatUp}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className={`pointer-events-auto mb-2 rounded-[var(--radius-control)] border ${tone} p-3.5 shadow-[0_0_0_1px_rgba(232,128,95,0.12),0_18px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl`}
            >
              <div className="flex items-center gap-2.5">
                <motion.span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] ${
                    entry.status === 'done'
                      ? 'bg-success/20 text-success'
                      : entry.status === 'failed'
                        ? 'bg-danger/20 text-danger'
                        : 'bg-accent/20 text-accent'
                  }`}
                  animate={entry.status === 'downloading' && !reduced ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                  transition={{
                    duration: 1.4,
                    repeat: entry.status === 'downloading' && !reduced ? Infinity : 0,
                  }}
                >
                  {entry.status === 'done' ? <Check size={15} /> : entry.status === 'failed' ? <X size={15} /> : <Download size={15} />}
                </motion.span>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[12px] font-semibold text-text">
                    {entry.status === 'done'
                      ? 'Saved to Inbox'
                      : entry.status === 'failed'
                        ? 'Download failed — upload the file instead'
                        : 'Downloading link…'}
                  </p>
                  <p className="truncate font-mono text-[10px] text-muted">{entry.url}</p>
                </div>
                <button type="button" onClick={() => remove(entry.jobId)} aria-label="Dismiss download status" className="text-muted hover:text-text">
                  <X size={13} />
                </button>
              </div>
              {entry.status === 'downloading' ? (
                <div className="mt-3 flex gap-[3px]" role="progressbar" aria-label="Link download progress" aria-valuenow={entry.percent >= 0 ? entry.percent : undefined} aria-valuemin={0} aria-valuemax={100}>
                  {Array.from({ length: SEGMENTS }, (_, index) => (
                    <motion.span
                      key={index}
                      initial={false}
                      animate={{ opacity: index < filled ? 1 : 0.18 }}
                      transition={{ duration: 0.12 }}
                      className={`h-2.5 flex-1 rounded-[2px] ${index < filled ? 'bg-accent' : 'bg-border'}`}
                    />
                  ))}
                </div>
              ) : null}
              {entry.percent >= 0 ? (
                <p className="mt-1.5 text-right font-mono text-[10px] font-semibold tracking-wider text-accent">{entry.percent}%</p>
              ) : null}
              {entry.status === 'failed' ? (
                <button
                  type="button"
                  onClick={() => {
                    setUploadOpen(true, null, entry.url);
                    remove(entry.jobId);
                  }}
                  className="mt-3 w-full rounded-control border border-accent/50 bg-accent/10 px-3 py-2 font-mono text-[12px] uppercase tracking-wider text-accent hover:bg-accent/20"
                >
                  Upload file manually instead
                </button>
              ) : null}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
