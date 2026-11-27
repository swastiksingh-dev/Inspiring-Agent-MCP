/**
 * Single swap point for every brand image (COMPONENT_ARCHITECTURE.md §4).
 * Session 2 ships placeholders at these paths; Session 3 drops real assets
 * into the same public folder and changes nothing but these strings.
 */
export const assets = {
  banner: '/assets/banner.png',
  socialPreview: '/assets/social-preview.png',
  mascot: '/assets/mascot.png',
  mascotSprite: '/assets/mascot-sprite.png',
  logo: '/assets/logo-mark.svg',
  heroAscii: '/assets/hero-ascii.png',
  emptyLibrary: '/assets/empty-library.png',
  emptyInbox: '/assets/empty-inbox.png',
} as const;

/**
 * Summary thumbnails are home-relative; item-detail frames/file paths are
 * absolute. Normalise both to a `/files/*` URL rooted at the library home.
 */
export function fileUrl(
  value: string | null | undefined,
  version?: string | number | null,
): string | undefined {
  if (!value) return undefined;
  let normalized = value.replace(/\\/g, '/').replace(/^\/+/, '');
  const rooted = /(?:^|\/)(library|inbox)\/(.+)$/.exec(normalized);
  if (rooted) normalized = `${rooted[1]}/${rooted[2]}`;
  const suffix = version ? `?v=${encodeURIComponent(String(version))}` : '';
  return `/files/${normalized}${suffix}`;
}
