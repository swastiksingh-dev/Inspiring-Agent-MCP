import { skillText } from '../skills/index.js';

export const MOTION_EVENTS = [
  'quiet open',
  'beat or hit',
  'rising pulse',
  'sound change / warmer drop',
  'silence',
  'one 3D depth move',
  'match cut',
  'light leak (secondary only)',
  'finishing stack (every shot)',
  'anti-patterns',
] as const;

/** Read a tested recipe from the bundled guide, optionally for one sound event. */
export async function getMotion(homeDir: string, event?: string): Promise<string> {
  const guide = await skillText(homeDir, 'motion-recipes');
  if (!event) return guide;
  const wanted = event.trim().toLowerCase();
  const heading = guide.split(/\r?\n/).findIndex(
    (line) => line.startsWith('## ') && line.slice(3).trim().toLowerCase().includes(wanted),
  );
  if (heading < 0) {
    throw new Error(
      `No motion recipe for '${event}'. Available: ${MOTION_EVENTS.join(', ')}.`,
    );
  }
  const lines = guide.split(/\r?\n/);
  const end = lines.findIndex((line, index) => index > heading && line.startsWith('## '));
  return lines.slice(heading, end < 0 ? undefined : end).join('\n').trim();
}
