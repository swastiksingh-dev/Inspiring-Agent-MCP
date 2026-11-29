import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

/** Shared 2px accent focus ring (DESIGN_SYSTEM.md §5 / ACCESSIBILITY.md §2). */
export const focusRing =
  'focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

const BASE =
  `w-full rounded-[var(--radius-control)] border border-border bg-surface px-3 text-sm text-text placeholder:text-muted transition-colors ${focusRing} aria-[invalid=true]:border-danger`;

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${BASE} h-10 ${className}`} {...rest} />;
}

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${BASE} py-2 leading-6 ${className}`} {...rest} />;
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mono-label mb-2 block">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="mt-1 block text-[13px] text-danger">
          {error}
        </span>
      ) : hint ? (
        <span className="mt-1 block text-[13px] text-muted">{hint}</span>
      ) : null}
    </label>
  );
}
