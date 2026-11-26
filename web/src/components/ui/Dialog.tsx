import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button.js';

interface Props {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  trigger?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  /** Keep the dialog open while a native file chooser is active. */
  dismissable?: boolean;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  children,
  footer,
  width = 'max-w-[560px]',
  dismissable = true,
}: Props) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger> : null}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <RadixDialog.Content
          onPointerDownOutside={dismissable ? undefined : (event) => event.preventDefault()}
          onInteractOutside={dismissable ? undefined : (event) => event.preventDefault()}
          className={`dialog-content fixed left-1/2 top-1/2 z-50 w-[calc(100%-32px)] ${width} max-h-[calc(100vh-32px)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-dialog)] border border-border bg-raised p-6 shadow-2xl`}
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <RadixDialog.Title className="font-mono text-lg font-semibold leading-7 text-text">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="mt-1 text-sm leading-5 text-muted">
                  {description}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close asChild>
              <Button variant="ghost" size="sm" iconOnly aria-label="Close dialog">
                <X size={18} />
              </Button>
            </RadixDialog.Close>
          </div>
          <div className="scrollbar-none max-h-[calc(100vh-220px)] overflow-y-auto">{children}</div>
          {footer ? <div className="mt-6 flex justify-end gap-2">{footer}</div> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
