export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-[var(--radius-control)] bg-raised ${className}`}
    >
      <div className="iam-shimmer absolute inset-0" />
    </div>
  );
}

export function CardSkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="columns-2 gap-3 md:columns-3 lg:columns-4 2xl:columns-5">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="mb-3 break-inside-avoid rounded-[var(--radius-card)] border border-border bg-surface p-3">
          <Skeleton className="aspect-[16/9] w-full" />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
