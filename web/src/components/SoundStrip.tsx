import { Activity, AudioLines } from 'lucide-react';
import type { ItemDetail } from '../api/client.js';
import { fileUrl } from '../assets.js';

/** Clickable sound map: click a moment to seek the video there. */
export function SoundStrip({ item, onSeek }: { item: ItemDetail; onSeek: (seconds: number) => void }) {
  if (!item.audio) return null;
  const image = fileUrl(item.soundMapPath, item.updatedAt);
  const duration = item.durationSec ?? 0;

  return (
    <section className="mt-5 rounded-card border border-border bg-surface p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="mono-label flex items-center gap-2"><AudioLines size={14} /> Sound design</h2>
        {item.audio.estimatedBpm ? (
          <span className="rounded-chip border border-accent-2/40 px-1.5 py-0.5 font-mono text-[10px] text-accent-2">~{item.audio.estimatedBpm} BPM (estimated)</span>
        ) : null}
        {!item.audio.hasAudio ? <span className="mono-label text-muted">no audio track</span> : null}
      </div>
      <p className="text-[13px] leading-5 text-text">{item.audio.summary}</p>
      {image && duration > 0 ? (
        <button
          type="button"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
            onSeek(ratio * duration);
          }}
          aria-label="Jump to a moment in the sound map"
          className="mt-3 block w-full overflow-hidden rounded-control border border-border"
        >
          <img src={image} alt={`Sound map for ${item.title}`} className="w-full" loading="lazy" />
        </button>
      ) : null}
      {item.audio.warnings.length ? (
        <ul className="mt-2 space-y-1 text-[12px] text-warning">
          {item.audio.warnings.map((warning) => <li key={warning}>· {warning}</li>)}
        </ul>
      ) : null}
      {(item.audio.peakMoments ?? []).length ? (
        <p className="mt-3 flex flex-wrap items-center gap-1 font-mono text-[10px] text-muted">
          <Activity size={11} className="text-accent" /> Sound changes:
          {(item.audio.peakMoments ?? []).slice(0, 8).map((time) => (
            <button key={time} type="button" onClick={() => onSeek(time)} className="rounded bg-raised px-1.5 py-0.5 text-accent hover:bg-accent/10">
              {time.toFixed(1)}s
            </button>
          ))}
        </p>
      ) : null}
    </section>
  );
}
