import { X } from 'lucide-react';
import type { ReactNode } from 'react';

type Tone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | 'info';

const TONE: Record<Tone, string> = {
  neutral: 'border-border bg-surface text-muted',
  accent: 'border-accent/40 bg-accent/10 text-accent',
  success: 'border-success/40 bg-success/10 text-success',
  danger: 'border-danger/40 bg-danger/10 text-danger',
  warning: 'border-warning/40 bg-warning/10 text-warning',
  info: 'border-accent-2/40 bg-accent-2/10 text-accent-2',
};

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-chip border px-2 py-0.5 font-mono text-[11px] font-medium uppercase leading-4 tracking-[0.06em] ${TONE[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Chip({
  children,
  onRemove,
  onClick,
  active = false,
}: {
  children: ReactNode;
  onRemove?: () => void;
  onClick?: () => void;
  active?: boolean;
}) {
  // The label and the remove control are sibling buttons inside a plain span —
  // never a button nested in a button (or a fake role=button inside a button).
  const shell = 'inline-flex items-center gap-1 rounded-chip border px-2.5 py-1 font-mono text-[12px] transition-colors';
  const tone = active
    ? 'border-accent bg-accent/10 text-accent'
    : 'border-border bg-surface text-muted hover:text-text';
  const removeButton = onRemove ? (
    <button
      type="button"
      aria-label="Remove tag"
      onClick={(event) => {
        event.stopPropagation();
        onRemove();
      }}
      className="rounded-full p-0.5 hover:bg-raised"
    >
      <X size={11} />
    </button>
  ) : null;

  if (onClick) {
    return (
      <span className={`${shell} ${tone}`}>
        <button type="button" onClick={onClick} aria-pressed={active} className="min-w-0">
          {children}
        </button>
        {removeButton}
      </span>
    );
  }
  return (
    <span className={`${shell} border-border bg-surface text-muted`}>
      <span className="min-w-0">{children}</span>
      {removeButton}
    </span>
  );
}
