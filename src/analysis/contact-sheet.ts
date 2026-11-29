import sharp from 'sharp';
import type { FrameReason } from '../types.js';

export interface SheetFrame {
  buffer: Buffer;
  time: number;
  reason: FrameReason;
  index: number;
}

export interface ContactSheetOptions {
  durationSec?: number;
  columns?: number;
  tileWidth?: number;
  /** Extra context baked into the sheet (e.g. a window-fallback note). */
  note?: string;
}

export interface WindowFramesInput {
  frames: SheetFrame[];
  startSec: number;
  endSec: number;
  limit?: number;
  durationSec?: number | null;
}

export interface WindowFramesResult {
  frames: SheetFrame[];
  fromSec: number;
  toSec: number;
  /** Human-readable note for the caller AND the generated sheet metadata. */
  note: string;
  clamped: boolean;
  usedFallback: boolean;
}

const HEADER_HEIGHT = 46;
const LABEL_HEIGHT = 38;
const TIMELINE_HEIGHT = 16;
const FOOTER_HEIGHT = 20;

/** Kept for existing callers (MCP text notes) — 0:06.6, 1:12.0. */
export function formatTimestamp(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${rest}`;
}

/** Tile timecode with a fixed two-digit minute field: 00:12.4. */
export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const rest = (safe % 60).toFixed(1).padStart(4, '0');
  return `${String(minutes).padStart(2, '0')}:${rest}`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function truncate(value: string, max = 150): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function svg(width: number, height: number, body: string, background = '#141414'): Buffer {
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="100%" fill="${background}"/>${body}</svg>`,
  );
}

const REASON_LABEL: Record<FrameReason, string> = {
  cut: 'CUT',
  beat: 'AUDIO',
  checkpoint: 'HOLD',
};
const REASON_COLOR: Record<FrameReason, string> = {
  cut: '#E8805F',
  beat: '#3E6FB0',
  checkpoint: '#8A8A8A',
};
const BADGE_TEXT_COLOR: Record<FrameReason, string> = {
  cut: '#0B0B0C',
  beat: '#FFFFFF',
  checkpoint: '#0B0B0C',
};

/**
 * One legible storyboard from cached frames. Tiles carry a two-digit timecode,
 * a frame id, the delta since the previous frame and a reason badge; the header
 * and timeline still show overall coverage. Width never exceeds 1600 px.
 */
export async function buildContactSheet(
  frames: SheetFrame[],
  options: ContactSheetOptions = {},
): Promise<Buffer> {
  const tileWidth = Math.min(400, Math.max(120, options.tileWidth ?? 400));
  const tileHeight = Math.round((tileWidth * 9) / 16);
  const columns = Math.max(1, options.columns ?? Math.min(4, Math.max(1, frames.length || 1)));
  const rows = Math.ceil(frames.length / columns);
  const width = columns * tileWidth;
  const height =
    HEADER_HEIGHT + rows * (tileHeight + LABEL_HEIGHT) + TIMELINE_HEIGHT + FOOTER_HEIGHT;

  const duration = options.durationSec && options.durationSec > 0 ? options.durationSec : null;
  const times = frames.map((frame) => frame.time);
  const first = times.length ? Math.min(...times) : 0;
  const last = times.length ? Math.max(...times) : 0;
  const range = duration
    ? `${formatTimecode(first)}–${formatTimecode(last)} of ${formatTimecode(duration)}`
    : `${formatTimecode(first)}–${formatTimecode(last)}`;

  // Deltas are computed from time order, not from the order tiles are supplied in.
  const deltaByFrame = new Map<SheetFrame, number>();
  let previous: number | null = null;
  for (const frame of [...frames].sort((a, b) => a.time - b.time)) {
    deltaByFrame.set(frame, previous === null ? 0 : Math.max(0, frame.time - previous));
    previous = frame.time;
  }

  const note = truncate(options.note ?? '');
  const composites: Array<{ input: Buffer; left: number; top: number }> = [];
  composites.push({
    input: svg(
      width,
      HEADER_HEIGHT,
      `<text x="12" y="18" font-family="monospace" font-size="16" font-weight="bold" fill="#E8805F">KEY FRAMES</text>` +
        `<text x="${width - 12}" y="18" text-anchor="end" font-family="monospace" font-size="13" fill="#EDEDED">${escapeXml(
          `${frames.length} frames · ${range}`,
        )}</text>` +
        `<text x="12" y="38" font-family="monospace" font-size="11" fill="${
          note ? '#E8B45F' : '#8A8A8A'
        }">${escapeXml(note || 'CUT / AUDIO / HOLD · coverage timeline below')}</text>`,
    ),
    left: 0,
    top: 0,
  });

  for (let index = 0; index < frames.length; index += 1) {
    const frame: SheetFrame | undefined = frames[index];
    if (!frame) continue;
    const left = (index % columns) * tileWidth;
    const top = HEADER_HEIGHT + Math.floor(index / columns) * (tileHeight + LABEL_HEIGHT);
    composites.push({
      input: await sharp(frame.buffer)
        .resize(tileWidth, tileHeight, { fit: 'cover' })
        .jpeg({ quality: 88 })
        .toBuffer(),
      left,
      top,
    });

    const reason = REASON_LABEL[frame.reason];
    const badgeWidth = reason.length * 8 + 16;
    const delta = deltaByFrame.get(frame) ?? 0;
    const deltaText =
      deltaByFrame.has(frame) && delta > 0 ? `Δ +${delta.toFixed(1)}s` : 'Δ start';
    composites.push({
      input: svg(
        tileWidth,
        LABEL_HEIGHT,
        `<rect x="0" y="0" width="100%" height="100%" fill="#0B0B0C"/>` +
          `<text x="10" y="17" font-family="monospace" font-size="14" font-weight="bold" fill="#E8805F">f${String(
            frame.index,
          ).padStart(3, '0')}</text>` +
          `<text x="66" y="17" font-family="monospace" font-size="15" font-weight="bold" fill="#EDEDED">${formatTimecode(
            frame.time,
          )}</text>` +
          `<rect x="${tileWidth - 10 - badgeWidth}" y="3" width="${badgeWidth}" height="17" rx="8" fill="${
            REASON_COLOR[frame.reason]
          }"/>` +
          `<text x="${tileWidth - 10 - badgeWidth / 2}" y="15" text-anchor="middle" font-family="monospace" font-size="11" font-weight="bold" fill="${
            BADGE_TEXT_COLOR[frame.reason]
          }">${reason}</text>` +
          `<text x="10" y="33" font-family="monospace" font-size="12" fill="#8A8A8A">${deltaText} since previous</text>`,
      ),
      left,
      top: top + tileHeight,
    });
  }

  // Empty cells are styled rather than left as raw background.
  for (let index = frames.length; index < columns * rows; index += 1) {
    const left = (index % columns) * tileWidth;
    const top = HEADER_HEIGHT + Math.floor(index / columns) * (tileHeight + LABEL_HEIGHT);
    composites.push({
      input: svg(tileWidth, tileHeight + LABEL_HEIGHT, '', '#101011'),
      left,
      top,
    });
  }

  const timelineTop = HEADER_HEIGHT + rows * (tileHeight + LABEL_HEIGHT);
  const trackStart = 12;
  const trackWidth = Math.max(1, width - trackStart * 2);
  const ticks = frames
    .map((frame) => {
      const ratio = duration && duration > 0 ? Math.max(0, Math.min(1, frame.time / duration)) : 0;
      const x = trackStart + ratio * trackWidth;
      return `<rect x="${x.toFixed(1)}" y="3" width="3" height="10" fill="#E8805F"/>`;
    })
    .join('');
  composites.push({
    input: svg(
      width,
      TIMELINE_HEIGHT,
      `<rect x="${trackStart}" y="7" width="${trackWidth}" height="2" fill="#262626"/>${ticks}`,
    ),
    left: 0,
    top: timelineTop,
  });
  composites.push({
    input: svg(
      width,
      FOOTER_HEIGHT,
      `<text x="12" y="14" font-family="monospace" font-size="12" fill="#8A8A8A">` +
        `CUT visual change · AUDIO sound change · HOLD coverage checkpoint  |  Δ time since previous frame` +
        `</text>`,
    ),
    left: 0,
    top: timelineTop + TIMELINE_HEIGHT,
  });

  return sharp({ create: { width, height, channels: 3, background: '#0B0B0C' } })
    .composite(composites)
    .jpeg({ quality: 85 })
    .toBuffer();
}

/**
 * Safe time-window selection for `get_item_image(startSec, endSec, limit)`.
 * Bounds are clamped to the film duration, and a narrow window with no cached
 * frames falls back to the nearest cached frames with an explicit note so the
 * caller never silently presents unrelated frames as if they were in-window.
 * Agent 6 wires this into the MCP tool without changing its output shape.
 */
export function selectWindowFrames(input: WindowFramesInput): WindowFramesResult {
  const limit = Math.max(1, Math.min(12, Math.floor(input.limit ?? 12)));
  const frames = [...input.frames].sort((a, b) => a.time - b.time);
  const times = frames.map((frame) => frame.time);
  const knownMax =
    input.durationSec && input.durationSec > 0
      ? input.durationSec
      : times.length
        ? Math.max(...times)
        : 0;
  const requestedFrom = Number.isFinite(input.startSec) ? Math.max(0, input.startSec) : 0;
  const requestedTo = Number.isFinite(input.endSec)
    ? Math.max(0, input.endSec)
    : knownMax || requestedFrom + 1;
  // Without a known duration, allow a little room past the last cached frame.
  const maxSec = Math.max(knownMax, requestedFrom + 1, requestedTo) || requestedFrom + 1;
  const clamp = (value: number): number => Math.max(0, Math.min(maxSec, value));

  let fromSec = clamp(requestedFrom);
  let toSec = clamp(requestedTo);
  if (toSec <= fromSec) {
    if (fromSec >= maxSec) fromSec = Math.max(0, maxSec - 1);
    toSec = Math.min(maxSec, fromSec + 1);
    if (toSec <= fromSec) toSec = fromSec + 1;
  }
  const clamped =
    Math.abs(fromSec - requestedFrom) > 0.001 || Math.abs(toSec - requestedTo) > 0.001;
  const rangeText = `${formatTimecode(fromSec)}–${formatTimecode(toSec)}`;

  const inWindow = frames.filter((frame) => frame.time >= fromSec - 1e-6 && frame.time <= toSec + 1e-6);
  let selected: SheetFrame[];
  let note: string;
  let usedFallback = false;
  if (inWindow.length) {
    selected = inWindow.slice(0, limit);
    note = `Window ${rangeText}: ${selected.length} cached frame(s), no new analysis run.`;
  } else {
    const midpoint = (fromSec + toSec) / 2;
    selected = [...frames]
      .sort((a, b) => Math.abs(a.time - midpoint) - Math.abs(b.time - midpoint))
      .slice(0, limit)
      .sort((a, b) => a.time - b.time);
    usedFallback = selected.length > 0;
    note = usedFallback
      ? `No cached frames in ${rangeText}; showing ${selected.length} nearest cached frame(s) as a fallback (not from this window).`
      : `No cached frames in ${rangeText} and no frames to fall back to. Retry analysis to rebuild them.`;
  }
  if (clamped) note += ` Bounds clamped to 00:00.0–${formatTimecode(maxSec)}.`;
  return {
    frames: selected,
    fromSec: Math.round(fromSec * 100) / 100,
    toSec: Math.round(toSec * 100) / 100,
    note,
    clamped,
    usedFallback,
  };
}
