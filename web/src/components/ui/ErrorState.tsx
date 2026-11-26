import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button.js';

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-danger/30 bg-danger/5 px-6 py-10 text-center"
    >
      <AlertTriangle className="text-danger" size={28} />
      <p className="max-w-md text-sm leading-6 text-text">{message}</p>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          <RefreshCw size={14} /> Retry
        </Button>
      ) : null}
    </div>
  );
}
