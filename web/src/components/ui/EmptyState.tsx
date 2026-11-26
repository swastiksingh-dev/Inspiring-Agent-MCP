import type { ReactNode } from 'react';
import { Mascot, type MascotState } from '../../motion/Mascot.js';

/** Mascot + copy + CTA. One visual focus only — no competing background art. */
export function EmptyState({
  title,
  message,
  action,
  mascot = 'idle',
}: {
  title: string;
  message: string;
  action?: ReactNode;
  mascot?: MascotState;
}) {
  return (
    <div className="relative flex min-h-[340px] flex-col items-center justify-center overflow-hidden rounded-[var(--radius-card)] border border-dashed border-border bg-surface/40 px-6 py-12 text-center">
      <div className="ascii-empty pointer-events-none absolute inset-0" />
      <div className="relative z-10 flex max-w-md flex-col items-center">
        <div className="rounded-full border border-border bg-bg/60 p-3">
          <Mascot state={mascot} size={72} noCelebrate />
        </div>
        <h2 className="mt-5 font-mono text-lg font-semibold text-text">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-muted">{message}</p>
        {action ? <div className="mt-6">{action}</div> : null}
      </div>
    </div>
  );
}
