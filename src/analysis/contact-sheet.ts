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
}

const HEADER_HEIGHT = 38;
const LABEL_HEIGHT = 26;
const TIMELINE_HEIGHT = 16;
const FOOTER_HEIGHT = 20;

/** Readable clock used on every tile: 0:06.6, 1:12.0. */
export function formatTimestamp(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${rest}`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function svg(width: number, height: number, body: string, background = '#141414'): Buffer {
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="100%" fill="${background}"/>${body}</svg>`,
  );
}

const REASON_LABEL: Record<FrameReason, string> = {
  cut: 'CUT',
  beat: 'BEAT',
  checkpoint: 'CHECK',
};
const REASON_COLOR: Record<FrameReason, string> = {
  cut: '#E8805F',
  beat: '#3E6FB0',
  checkpoint: '#8A8A8A',
};

/**
 * Build one legible storyboard from cached frames. Wide enough for a vision
 * model to read after downscaling, with time, reason and a timeline so the
 * coverage of the film is obvious at a glance.
 */
export async function buildContactSheet(
  frames: SheetFrame[],
  options: ContactSheetOptions = {},
): Promise<Buffer> {
  const tileWidth = options.tileWidth ?? 400;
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
    ? `${formatTimestamp(first)}–${formatTimestamp(last)} of ${formatTimestamp(duration)}`
    : `${formatTimestamp(first)}–${formatTimestamp(last)}`;

  const composites: Array<{ input: Buffer; left: number; top: number }> = [];
  composites.push({
    input: svg(
      width,
      HEADER_HEIGHT,
      `<text x="12" y="25" font-family="monospace" font-size="16" font-weight="bold" fill="#E8805F">KEY FRAMES</text>` +
        `<text x="${width - 12}" y="25" text-anchor="end" font-family="monospace" font-size="14" fill="#8A8A8A">${escapeXml(
          `${frames.length} frames · ${range}`,
        )}</text>`,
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
    composites.push({
      input: svg(
        tileWidth,
        LABEL_HEIGHT,
        `<text x="10" y="18" font-family="monospace" font-size="15" font-weight="bold" fill="#EDEDED">#${String(
          frame.index,
        ).padStart(2, '0')}</text>` +
          `<text x="52" y="18" font-family="monospace" font-size="15" fill="#EDEDED">${formatTimestamp(
            frame.time,
          )}</text>` +
          `<text x="${tileWidth - 10}" y="18" text-anchor="end" font-family="monospace" font-size="13" fill="${
            REASON_COLOR[frame.reason]
          }">${REASON_LABEL[frame.reason]}</text>`,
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
        `● cut   ◆ sound change   · checkpoint   |   frames chosen across the whole film` +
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
