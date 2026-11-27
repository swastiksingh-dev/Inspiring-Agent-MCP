import { ArrowLeft, Images } from 'lucide-react';
import { useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useItem, useUsage } from '../api/hooks.js';
import { fileUrl } from '../assets.js';
import { FrameStrip } from '../components/FrameStrip.js';
import { MetadataPanel } from '../components/MetadataPanel.js';
import { Preview } from '../components/Preview.js';
import { UsagePanel } from '../components/UsagePanel.js';
import { Button } from '../components/ui/Button.js';
import { CardSkeletonGrid } from '../components/ui/Skeleton.js';
import { ErrorState } from '../components/ui/ErrorState.js';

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
      <h1 className="mb-6 truncate font-mono text-2xl font-bold text-text">{detail.title}</h1>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          <Preview item={detail} videoRef={videoRef} />
          <FrameStrip item={detail} onSeek={seek} />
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
