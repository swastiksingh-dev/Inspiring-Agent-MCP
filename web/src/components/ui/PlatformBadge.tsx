import { Link2 } from 'lucide-react';

/**
 * Tiny source badge derived from the item's URL — no external logo assets and
 * no hardcoded off-palette colours. Platform marks are drawn in `currentColor`
 * so they inherit the design token of the surrounding surface.
 */
export function PlatformBadge({ url, size = 14 }: { url: string; size?: number }) {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    host = url.toLowerCase();
  }

  let platform = 'link';
  if (host.includes('youtube.com') || host.includes('youtu.be')) platform = 'youtube';
  else if (host.includes('twitter.com') || host.includes('x.com')) platform = 'x';
  else if (host.includes('pinterest')) platform = 'pinterest';
  else if (host.includes('instagram')) platform = 'instagram';
  else if (host.includes('tiktok')) platform = 'tiktok';
  else if (host.includes('vimeo')) platform = 'vimeo';

  const label = `Saved from ${platform}`;

  if (platform === 'link') {
    return (
      <span title={label} aria-label={label} className="inline-flex text-text">
        <Link2 size={size} />
      </span>
    );
  }

  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] border border-border bg-raised text-accent"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" className="fill-current stroke-current">
        {platform === 'youtube' ? (
          <>
            <rect width="16" height="16" rx="4" opacity="0.18" />
            <path d="M6.5 4.8 11.4 8l-4.9 3.2z" stroke="none" />
          </>
        ) : null}
        {platform === 'x' ? (
          <>
            <rect width="16" height="16" rx="4" opacity="0.18" />
            <path d="M4 4l8 8M12 4l-8 8" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          </>
        ) : null}
        {platform === 'pinterest' ? (
          <>
            <rect width="16" height="16" rx="4" opacity="0.18" />
            <text x="8" y="12" textAnchor="middle" fontSize="11" fontWeight="700" stroke="none">
              P
            </text>
          </>
        ) : null}
        {platform === 'instagram' ? (
          <>
            <rect width="16" height="16" rx="4" opacity="0.18" />
            <rect x="3.5" y="3.5" width="9" height="9" rx="2.5" fill="none" strokeWidth="1.2" />
            <circle cx="8" cy="8" r="2" fill="none" strokeWidth="1.2" />
            <circle cx="11" cy="5" r="0.7" stroke="none" />
          </>
        ) : null}
        {platform === 'tiktok' ? (
          <>
            <rect width="16" height="16" rx="4" opacity="0.18" />
            <path d="M9 3v7.2a2.2 2.2 0 1 1-2-2.2" fill="none" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M9 3c.4 1.5 1.3 2.2 2.8 2.3" fill="none" strokeWidth="1.2" strokeLinecap="round" />
          </>
        ) : null}
        {platform === 'vimeo' ? (
          <>
            <rect width="16" height="16" rx="4" opacity="0.18" />
            <path
              d="M3 10c.7-2 2.3-3.1 3.7-2.7 1.6.4.5 2.5-.8 2.5-.7 0-1.2-.4-1.4-.9C3.8 8.3 5 6 8 5.5c2.5-.4 3.5 1.3 3.7 3 .2 1.6-1.3 3-3.4 3-1.9 0-3-1-4.3-3.5z"
              stroke="none"
            />
          </>
        ) : null}
      </svg>
    </span>
  );
}
