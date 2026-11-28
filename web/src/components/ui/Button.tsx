import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  asChild?: boolean;
  iconOnly?: boolean;
  children?: ReactNode;
}

const VARIANT: Record<NonNullable<Props['variant']>, string> = {
  primary: 'bg-accent text-bg hover:brightness-110 active:brightness-95',
  secondary: 'bg-surface text-text border border-border hover:bg-raised',
  ghost: 'bg-transparent text-muted hover:bg-raised hover:text-text',
  danger: 'bg-danger text-bg hover:brightness-110',
};
const SIZE: Record<NonNullable<Props['size']>, string> = {
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  asChild = false,
  iconOnly = false,
  className = '',
  children,
  disabled,
  ...rest
}: Props) {
  const Component = asChild ? Slot : 'button';
  const classes = [
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] font-mono font-medium tracking-tight transition-[filter,background-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45',
    VARIANT[variant],
    SIZE[size],
    iconOnly ? 'w-10 px-0' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (asChild) {
    return (
      <Component className={classes} {...rest}>
        {children}
      </Component>
    );
  }
  return (
    <Component type="button" className={classes} disabled={disabled || loading} {...rest}>
      {loading ? (
        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </Component>
  );
}
