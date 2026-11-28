import { motion } from 'framer-motion';
import { Check, FilePenLine, RotateCcw, X } from 'lucide-react';
import type { AiProposal } from '../../api/ai.js';
import { useMotionPreference } from '../../motion/useReducedMotion.js';
import { Button } from '../ui/Button.js';

export function EditProposalCard({
  proposal,
  onApply,
  onDiscard,
  busy,
  status,
  undoToken,
  onRevert,
}: {
  proposal: AiProposal;
  onApply: () => void;
  onDiscard: () => void;
  busy: boolean;
  status: 'pending' | 'applied' | 'discarded';
  undoToken?: string | null;
  onRevert?: () => void;
}) {
  const reduced = useMotionPreference();
  const label = {
    taste: 'taste.md',
    item: 'reference details',
    tags: 'tags',
    comment: 'comment',
    note: 'new note → Inbox',
  }[proposal.kind];

  if (status !== 'pending') {
    return (
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="my-3 flex items-center gap-3 rounded-card border border-border bg-bg px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-muted"
      >
        <span className={status === 'applied' ? 'text-success' : ''}>
          {status === 'applied' ? `✓ Applied ${label}` : '✕ Discarded'}
        </span>
        {status === 'applied' && undoToken && onRevert ? (
          <Button size="sm" variant="ghost" onClick={onRevert} className="ml-auto normal-case tracking-normal">
            <RotateCcw size={12} /> Revert
          </Button>
        ) : null}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 320, damping: 26 }}
      className="my-3 rounded-card border border-accent/40 bg-raised p-3"
    >
      <p className="mono-label mb-2 flex items-center gap-2 text-accent"><FilePenLine size={13} /> Proposed · {label}</p>
      <p className="text-sm font-semibold text-text">{proposal.title}</p>
      {proposal.before ? (
        <pre className="mt-2 max-h-32 overflow-auto rounded-control border border-border bg-bg p-2 font-mono text-[11px] leading-4 text-muted line-through">{proposal.before.slice(0, 1200)}</pre>
      ) : null}
      <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-control border border-accent/30 bg-bg p-2 font-mono text-[11px] leading-4 text-text">{proposal.after?.slice(0, 2000)}</pre>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDiscard}><X size={13} /> Discard</Button>
        <Button size="sm" variant="primary" loading={busy} onClick={onApply}><Check size={13} /> Apply</Button>
      </div>
    </motion.div>
  );
}
