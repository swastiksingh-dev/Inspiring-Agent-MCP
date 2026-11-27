import { FileText } from 'lucide-react';
import { useState } from 'react';
import { fileUrl } from '../../assets.js';

/** Lazy image with a quiet fallback — analysis may not have produced a thumbnail yet. */
export function Thumb({
  path,
  alt,
  className = '',
  fallbackLabel,
  version,
}: {
  path: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  version?: string | number | null;
}) {
  const [failed, setFailed] = useState(false);
  const src = fileUrl(path, version);
  if (!src || failed) {
    return (
      <span className={`flex items-center justify-center bg-raised font-mono text-[10px] uppercase text-muted ${className}`}>
        {fallbackLabel ? <span>{fallbackLabel}</span> : <FileText size={22} strokeWidth={1.4} />}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
