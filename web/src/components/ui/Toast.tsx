import * as RadixToast from '@radix-ui/react-toast';
import { X } from 'lucide-react';
import { useUiStore } from '../../store.js';

/** Bottom-right stack, 4 s auto-dismiss, optional action, polite live region. */
export function ToastStack() {
  const toasts = useUiStore((state) => state.toasts);
  const dismiss = useUiStore((state) => state.dismissToast);

  return (
    <RadixToast.Provider duration={4000} swipeDirection="right">
      {toasts.map((toast) => (
        <RadixToast.Root
          key={toast.id}
          onOpenChange={(open) => {
            if (!open) dismiss(toast.id);
          }}
          className="toast-root relative overflow-hidden rounded-[var(--radius-control)] border border-border bg-raised p-4 pl-5 shadow-2xl"
        >
          <span
            className={`absolute inset-y-0 left-0 w-1 ${
              toast.tone === 'error'
                ? 'bg-danger'
                : toast.tone === 'success'
                  ? 'bg-success'
                  : 'bg-accent'
            }`}
          />
          <RadixToast.Title className="font-mono text-[13px] font-semibold text-text">
            {toast.title}
          </RadixToast.Title>
          {toast.message ? (
            <RadixToast.Description className="mt-1 text-[13px] leading-5 text-muted">
              {toast.message}
            </RadixToast.Description>
          ) : null}
          {toast.actionLabel ? (
            <RadixToast.Action altText={toast.actionLabel} asChild>
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  dismiss(toast.id);
                }}
                className="mt-3 font-mono text-[12px] font-medium uppercase tracking-wider text-accent hover:underline"
              >
                {toast.actionLabel}
              </button>
            </RadixToast.Action>
          ) : null}
          <RadixToast.Close asChild>
            <button
              type="button"
              aria-label="Dismiss notification"
              className="absolute right-3 top-3 text-muted hover:text-text"
            >
              <X size={14} />
            </button>
          </RadixToast.Close>
        </RadixToast.Root>
      ))}
      <RadixToast.Viewport className="fixed bottom-6 right-6 z-[70] flex w-[360px] max-w-[calc(100vw-32px)] flex-col gap-2 outline-none" />
    </RadixToast.Provider>
  );
}
