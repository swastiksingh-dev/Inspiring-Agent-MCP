import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode, type TouchEvent } from 'react';
import { Button } from './Button.js';

interface Props {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  side?: 'right' | 'bottom';
  className?: string;
}

/** Radix Dialog side variant — item detail on mobile/tablet, taste editor. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  side = 'right',
  className = '',
}: Props) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const position =
    side === 'right'
      ? 'right-0 top-0 h-full w-full sm:w-[480px] border-l'
      : 'bottom-0 left-0 w-full max-h-[90vh] border-t rounded-t-[var(--radius-dialog)]';

  // Mobile sheets fill the screen; a downward swipe dismisses them (like the
  // native detail sheet). Esc and the close button still work on every size.
  const onTouchStart = (event: TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dy = touch.clientY - start.y;
    const dx = Math.abs(touch.clientX - start.x);
    if (dy > 80 && dx < dy / 2) onOpenChange?.(false);
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <RadixDialog.Content
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          className={`dialog-content fixed z-50 flex flex-col border-border bg-surface shadow-2xl ${position} ${className}`}
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" />
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <RadixDialog.Title className="font-mono text-base font-semibold text-text">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="mt-1 text-[13px] text-muted">
                  {description}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close asChild>
              <Button variant="ghost" size="sm" iconOnly aria-label="Close panel">
                <X size={18} />
              </Button>
            </RadixDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
