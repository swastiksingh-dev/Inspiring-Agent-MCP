import { Check, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { UsageRow } from '../api/client.js';
import { usePatchUsage } from '../api/hooks.js';

export function UsagePanel({ itemId, usage, history }: { itemId: string; usage: { total: number; good: number; bad: number }; history: UsageRow[] }) {
  const patch = usePatchUsage(itemId);
  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <h2 className="mono-label mb-3">Usage history</h2>
      <p className="mb-4 text-sm text-text">
        Used <span className="font-mono font-bold text-accent">{usage.total}</span> times ·{' '}
        <span className="font-mono text-success">{usage.good} good</span> ·{' '}
        <span className="font-mono text-danger">{usage.bad} bad</span>
      </p>
      {history.length === 0 ? (
        <p className="text-[13px] text-muted">No agent has used this reference yet.</p>
      ) : (
        <ul className="space-y-2">
          {history.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-control border border-border bg-bg px-3 py-2 text-[13px]">
              <span className="font-mono font-semibold text-text">{row.agentName}</span>
              <span className="text-muted">{row.purpose || 'used this reference'}</span>
              <span className="ml-auto font-mono text-[11px] text-muted">{new Date(row.createdAt).toLocaleDateString()}</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  aria-label={`Mark use by ${row.agentName} as good`}
                  aria-pressed={row.outcome === 'good'}
                  onClick={() => void patch.mutateAsync({ id: row.id, outcome: row.outcome === 'good' ? 'unknown' : 'good' })}
                  className={`rounded p-1 ${row.outcome === 'good' ? 'bg-success/15 text-success' : 'text-muted hover:text-success'}`}
                >
                  <ThumbsUp size={14} />
                </button>
                <button
                  type="button"
                  aria-label={`Mark use by ${row.agentName} as bad`}
                  aria-pressed={row.outcome === 'bad'}
                  onClick={() => void patch.mutateAsync({ id: row.id, outcome: row.outcome === 'bad' ? 'unknown' : 'bad' })}
                  className={`rounded p-1 ${row.outcome === 'bad' ? 'bg-danger/15 text-danger' : 'text-muted hover:text-danger'}`}
                >
                  <ThumbsDown size={14} />
                </button>
                {row.outcome === 'unknown' ? <Check size={12} className="self-center text-muted/50" /> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
