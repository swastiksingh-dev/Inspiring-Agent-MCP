import { ArrowLeft, Bot, Images, MessageSquare } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api, type AiComment } from '../api/client.js';
import { useItem, useUsage } from '../api/hooks.js';
import { fileUrl } from '../assets.js';
import { FrameStrip } from '../components/FrameStrip.js';
import { MetadataPanel } from '../components/MetadataPanel.js';
import { Preview } from '../components/Preview.js';
import { UsagePanel } from '../components/UsagePanel.js';
import { Button } from '../components/ui/Button.js';
import { focusRing } from '../components/ui/Input.js';
import { SoundStrip } from '../components/SoundStrip.js';
import { CardSkeletonGrid } from '../components/ui/Skeleton.js';
import { ErrorState } from '../components/ui/ErrorState.js';
import { useUiStore } from '../store.js';

export function ItemDetailScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const item = useItem(id);
  const usage = useUsage(id);
  const videoRef = useRef<HTMLVideoElement>(null);

  if (item.isLoading) return <div className="p-8"><CardSkeletonGrid count={4} /></div>;
  if (item.isError || !item.data) {
    return <div className="p-8"><ErrorState message={(item.error as Error)?.message ?? 'Item not found.'} onRetry={() => void item.refetch()} /></div>;
  }

  const detail = item.data;
  const sheet = fileUrl(detail.contactSheetPath, detail.updatedAt);
  const seek = (seconds: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
      void videoRef.current.play().catch(() => undefined);
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-28 pt-5 md:px-6 lg:pb-10">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-4 inline-flex items-center gap-2 font-mono text-[12px] text-muted hover:text-text"
      >
        <ArrowLeft size={15} /> Back
      </button>
      <h1 tabIndex={-1} className="mb-6 truncate font-mono text-2xl font-bold text-text outline-none">{detail.title}</h1>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          <Preview item={detail} videoRef={videoRef} />
          <FrameStrip item={detail} onSeek={seek} />
          <SoundStrip item={detail} onSeek={seek} />
          <CommentsPanel
            itemId={detail.id}
            comments={detail.comments ?? []}
            currentTime={() => videoRef.current?.currentTime ?? null}
          />
          {sheet ? (
            <details className="mt-4 rounded-card border border-border bg-surface p-4">
              <summary className="flex cursor-pointer items-center gap-2 font-mono text-[12px] uppercase tracking-wider text-muted">
                <Images size={14} /> Contact sheet · all key frames in one image
              </summary>
              <img src={sheet} alt={`Contact sheet for ${detail.title}`} className="mt-3 max-h-[50vh] w-full object-contain" loading="lazy" />
            </details>
          ) : null}
          <div className="mt-6">
            <UsagePanel itemId={detail.id} usage={usage.data?.stats ?? detail.usage} history={usage.data?.rows ?? []} />
          </div>
        </div>
        <div className="min-w-0">
          <div className="rounded-card border border-border bg-surface p-5">
            <MetadataPanel item={detail} />
          </div>
          <div className="mt-4 flex gap-2 lg:hidden">
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => navigate('/')}>Done</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Notes pinned to a reference. AI comments stay labelled until a human edits them. */
function CommentsPanel({
  itemId,
  comments,
  currentTime,
}: {
  itemId: string;
  comments: AiComment[];
  currentTime: () => number | null;
}) {
  const pushToast = useUiStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [pin, setPin] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      const time = pin ? currentTime() : null;
      await api.addComment(itemId, text.trim(), time ?? undefined);
      setText('');
      void queryClient.invalidateQueries({ queryKey: ['item', itemId] });
      pushToast({ title: 'Comment added', tone: 'success' });
    } catch (error) {
      pushToast({ title: 'Could not add comment', message: (error as Error).message, tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-5 rounded-card border border-border bg-surface p-4">
      <h2 className="mono-label mb-3 flex items-center gap-2"><MessageSquare size={14} /> Notes on this reference</h2>
      {comments.length === 0 ? (
        <p className="mb-3 text-[13px] text-muted">No notes yet. Pin an observation to a moment in the video.</p>
      ) : (
        <ul className="mb-3 space-y-2" role="list">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-control border border-border bg-bg px-3 py-2">
              <div className="mb-1 flex items-center gap-2">
                {comment.authorType === 'ai' ? (
                  <span className="flex items-center gap-1 rounded-chip border border-accent/40 px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent"><Bot size={10} /> AI</span>
                ) : null}
                {comment.timestampSec !== null && comment.timestampSec !== undefined ? (
                  <span className="font-mono text-[11px] text-accent-2">at {comment.timestampSec.toFixed(1)}s</span>
                ) : null}
                <span className="font-mono text-[10px] text-muted">{comment.author}</span>
              </div>
              <p className="whitespace-pre-wrap text-[13px] leading-5 text-text">{comment.text}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <textarea
          value={text}
          rows={2}
          aria-label="New comment"
          placeholder="What do you notice? What do you like?"
          onChange={(event) => setText(event.target.value)}
          className={`min-h-[44px] flex-1 rounded-control border border-border bg-bg p-2 text-[13px] text-text placeholder:text-muted ${focusRing}`}
        />
        <Button size="sm" variant="secondary" loading={saving} disabled={!text.trim()} onClick={() => void submit()}>Add note</Button>
      </div>
      <label className="mt-2 flex items-center gap-2 text-[12px] text-muted">
        <input type="checkbox" checked={pin} onChange={(event) => setPin(event.target.checked)} className={`h-3.5 w-3.5 accent-[var(--color-accent)] ${focusRing}`} />
        Pin to current video moment
      </label>
    </section>
  );
}
