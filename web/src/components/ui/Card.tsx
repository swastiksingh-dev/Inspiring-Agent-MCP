import { Slot } from '@radix-ui/react-slot';
import type { HTMLAttributes, ReactNode } from 'react';

/** shadcn-style card composition, restyled with the app's design tokens. */
export const CARD_CLASS =
  'relative overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface p-2.5 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

interface Props extends HTMLAttributes<HTMLElement> {
  asChild?: boolean;
  children?: ReactNode;
}

function Part({ asChild = false, className = '', children, ...rest }: Props) {
  const Component = asChild ? Slot : 'div';
  return (
    <Component className={className} {...rest}>
      {children}
    </Component>
  );
}

export function Card({ className = '', ...rest }: Props) {
  return <Part className={cn(CARD_CLASS, className)} {...rest} />;
}

/** Media area — keeps a 16:9 shape and a dark placeholder background. */
export function CardMedia({ className = '', ...rest }: Props) {
  return <Part className={cn('relative aspect-video w-full overflow-hidden rounded-[var(--radius-thumb)] bg-raised', className)} {...rest} />;
}

/** Title + meta row. */
export function CardHeader({ className = '', ...rest }: Props) {
  return <Part className={cn('px-1 pb-1 pt-3', className)} {...rest} />;
}

export function CardTitle({ className = '', ...rest }: Props) {
  return (
    <Part
      className={cn(
        'line-clamp-2 min-h-[40px] text-left font-mono text-[13px] font-semibold leading-5 text-text',
        className,
      )}
      {...rest}
    />
  );
}

export function CardDescription({ className = '', ...rest }: Props) {
  return (
    <Part
      className={cn('line-clamp-2 min-h-[36px] text-[12px] leading-[18px] text-muted', className)}
      {...rest}
    />
  );
}

/** Tags, rating and supporting details. */
export function CardContent({ className = '', ...rest }: Props) {
  return <Part className={cn('flex flex-col gap-2 px-1 pb-1', className)} {...rest} />;
}

export function CardFooter({ className = '', ...rest }: Props) {
  return <Part className={cn('flex items-center justify-between gap-2 px-1 pt-1', className)} {...rest} />;
}
