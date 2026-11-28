import { randomUUID } from 'node:crypto';
import {
  getJobByItemId,
  getItemFilePathAndType,
  insertJob,
  listJobsByStatus,
  resetRunningJobs,
  updateItemRow,
  updateJob,
} from '../db/repos.js';
import type { CoreContext, Item } from '../types.js';
import { analyzeAudio } from './audio.js';
import { analyzeImage } from './image.js';
import { analyzePdf } from './pdf.js';
import { analyzeVideo } from './video.js';

const BACKOFF_MS = [5_000, 30_000];
const MAX_ATTEMPTS = 3;

/** Single FIFO worker with persisted jobs, retries and crash recovery (FR-ANALYSIS-05). */
export class AnalysisQueue {
  private processing = false;
  private stopped = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly ctx: CoreContext;

  constructor(ctx: CoreContext) {
    this.ctx = ctx;
  }

  start(): void {
    this.stopped = false;
    resetRunningJobs(this.ctx.db);
    this.ctx.db
      .prepare("UPDATE items SET analysis_status = 'pending' WHERE analysis_status = 'running'")
      .run();
    this.schedule(0);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async enqueue(item: Item): Promise<{ jobId: string }> {
    const existing = getJobByItemId(this.ctx.db, item.id);
    if (existing && (existing.status === 'pending' || existing.status === 'running')) {
      return { jobId: existing.id };
    }
    const jobId = randomUUID();
    insertJob(this.ctx.db, {
      id: jobId,
      itemId: item.id,
      kind: item.type,
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    this.schedule(0);
    return { jobId };
  }

  async retry(itemId: string): Promise<{ jobId: string }> {
    const job = getJobByItemId(this.ctx.db, itemId);
    if (!job) throw new Error('No analysis job exists for this item.');
    if (job.status === 'running') throw new Error('Analysis is already running for this item.');
    updateJob(this.ctx.db, job.id, { status: 'pending', attempts: 0, lastError: null });
    updateItemRow(this.ctx.db, itemId, { analysisStatus: 'pending', analysisError: null });
    this.schedule(0);
    return { jobId: job.id };
  }

  status(itemId: string) {
    return getJobByItemId(this.ctx.db, itemId);
  }

  /** Poll until no pending/running jobs remain (used by integration tests). */
  async waitForIdle(timeoutMs = 30_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const pending = listJobsByStatus(this.ctx.db, 'pending').length;
      const running = listJobsByStatus(this.ctx.db, 'running').length;
      if (pending === 0 && running === 0 && !this.processing) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Analysis queue did not become idle in time.');
  }

  private schedule(delayMs: number): void {
    if (this.processing || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.process();
    }, delayMs);
    this.timer.unref?.();
  }

  private async process(): Promise<void> {
    if (this.processing || this.stopped) return;
    const next = listJobsByStatus(this.ctx.db, 'pending')[0];
    if (!next) return;
    this.processing = true;
    updateJob(this.ctx.db, next.id, { status: 'running', attempts: next.attempts + 1 });
    updateItemRow(this.ctx.db, next.itemId, { analysisStatus: 'running', analysisError: null });
    this.ctx.events.emit('analysis.started', { id: next.itemId, jobId: next.id, kind: next.kind });
    try {
      const item = getItemFilePathAndType(this.ctx.db, next.itemId);
      if (!item?.filePath) throw new Error('Item has no file to analyse.');
      if (this.stopped) return;
      switch (next.kind) {
        case 'video': {
          // Sound is measured first so the visual pass can choose frames that
          // line up with audio peaks. A broken audio track never blocks video.
          const audio = await analyzeAudio(this.ctx, next.itemId, item.filePath).catch(() => null);
          await analyzeVideo(this.ctx, next.itemId, item.filePath, audio);
          break;
        }
        case 'image':
        case 'gif':
          await analyzeImage(this.ctx, next.itemId, item.filePath, next.kind);
          break;
        case 'pdf':
          await analyzePdf(this.ctx, next.itemId, item.filePath);
          break;
        default:
          updateItemRow(this.ctx.db, next.itemId, { analysisStatus: 'done' });
      }
      updateJob(this.ctx.db, next.id, { status: 'done', lastError: null });
      this.ctx.events.emit('analysis.completed', { id: next.itemId, jobId: next.id });
    } catch (error) {
      if (this.stopped) return;
      const message = error instanceof Error ? error.message : String(error);
      const attempts = next.attempts + 1;
      if (attempts < MAX_ATTEMPTS) {
        updateJob(this.ctx.db, next.id, { status: 'pending', lastError: message });
        this.ctx.events.emit('analysis.progress', {
          id: next.itemId,
          jobId: next.id,
          retryIn: BACKOFF_MS[attempts - 1],
        });
        this.processing = false;
        this.schedule(BACKOFF_MS[attempts - 1] ?? 5_000);
        return;
      }
      updateJob(this.ctx.db, next.id, { status: 'failed', lastError: message });
      updateItemRow(this.ctx.db, next.itemId, { analysisStatus: 'failed', analysisError: message });
      this.ctx.events.emit('analysis.failed', { id: next.itemId, jobId: next.id, error: message });
    } finally {
      this.processing = false;
    }
    this.schedule(0);
  }
}
