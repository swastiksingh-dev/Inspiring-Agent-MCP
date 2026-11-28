import { motion } from 'framer-motion';
import { Check, ListChecks } from 'lucide-react';
import { useMotionPreference } from '../../motion/useReducedMotion.js';
import { springSnappy } from '../../motion/variants.js';

/** Agent-style plan checklist that fills in as tools run. */
export function PlanCard({ steps, done }: { steps: string[]; done: number }) {
  const reduced = useMotionPreference();
  const progress = steps.length ? Math.min(100, Math.round((done / steps.length) * 100)) : 0;
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduced ? { duration: 0.1 } : springSnappy}
      className="my-3 rounded-card border border-accent/25 bg-bg p-3"
    >
      <div className="mb-2 flex items-center gap-2">
        <ListChecks size={13} className="text-accent" />
        <p className="mono-label text-accent">Working plan</p>
        <span className="ml-auto font-mono text-[10px] text-muted">{progress}%</span>
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded-full bg-border">
        <motion.div
          className="h-full bg-accent"
          animate={{ width: `${progress}%` }}
          transition={reduced ? { duration: 0.1 } : springSnappy}
        />
      </div>
      <ol className="space-y-1.5">
        {steps.map((step, index) => {
          const complete = index < done;
          return (
            <motion.li
              key={`${index}-${step}`}
              initial={reduced ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reduced ? { duration: 0.1 } : { delay: index * 0.05 }}
              className="flex items-start gap-2 text-[12px] leading-5"
            >
              <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${complete ? 'border-success bg-success/20 text-success' : 'border-border text-muted'}`}>
                {complete ? <Check size={10} /> : <span className="font-mono text-[9px]">{index + 1}</span>}
              </span>
              <span className={complete ? 'text-muted line-through' : 'text-text'}>{step}</span>
            </motion.li>
          );
        })}
      </ol>
    </motion.div>
  );
}
