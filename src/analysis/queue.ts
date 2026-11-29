import { randomUUID } from 'node:crypto';
import * as repoNamespace from '../db/repos.js';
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
import { analyzeVideo, type AnalysisProgress } from './video.js';

const BACKOFF_MS = [5_000, 30_000];
const MAX_ATTEMPTS = 3;
const PROGRESS_THROTTLE_MS = 1_000;

/** Actionable, bounded message for the item's `analysis_error` field. */
function describeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  return (firstLine || 'Unknown analysis error.').slice(0, 400);
}

/**
 * Agent 5 owns the bulk item-reset SQL. Until `resetRunningItemAnalysis` lands
 * in db/repos.ts, start() uses typed repos calls instead of raw SQL here.
 */
type ResetRunningItems = (db: CoreContext['db']) => void;
const resetRunningItems = (
  repoNamespace as unknown as { resetRunningItemAnalysis?: ResetRunningItems }
).resetRunningItemAnalysis;

/** Single FIFO worker with persisted jobs, retries and crash recovery (FR-ANALYSIS-05). */
export class AnalysisQueue {
  private processing = false;
  private stopped = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly ctx: CoreContext;
  private readonly lastProgress = new Map<string, number>();

  constructor(ctx: CoreContext) {
    this.ctx = ctx;
  }

  start(): void {
    this.stopped = false;
    const runningJobs = listJobsByStatus(this.ctx.db, 'running');
    resetRunningJobs(this.ctx.db);
    if (resetRunningItems) {
      resetRunningItems(this.ctx.db);
    } else {
      for (const job of runningJobs) {
        updateItemRow(this.ctx.db, job.itemId, { analysisStatus: 'pending', analysisError: null });
      }
    }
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
    this.lastProgress.delete(job.id);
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

  /** At most one progress event per job per second; terminal events are always sent. */
  private emitProgress(
    itemId: string,
    jobId: string,
    stage: string,
    percent: number,
    detail?: string,
    force = false,
  ): void {
    const now = Date.now();
    const previous = this.lastProgress.get(jobId) ?? 0;
    if (!force && now - previous < PROGRESS_THROTTLE_MS) return;
    this.lastProgress.set(jobId, now);
    this.ctx.events.emit('analysis.progress', {
      id: itemId,
      jobId,
      stage,
      percent,
      ...(detail ? { detail } : {}),
    });
  }

  private schedule(delayMs: number): void {
    if (this.processing || this.timer || this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.process();
    }, delayMs);
    this.timer.unref?.();
  }

  /** Put an interrupted job back in the queue so a restart can resume it. */
  private requeue(jobId: string, itemId: string): void {
    updateJob(this.ctx.db, jobId, { status: 'pending' });
    updateItemRow(this.ctx.db, itemId, { analysisStatus: 'pending', analysisError: null });
  }

  private async process(): Promise<void> {
    if (this.processing || this.stopped) return;
    const next = listJobsByStatus(this.ctx.db, 'pending')[0];
    if (!next) return;
    this.processing = true;
    updateJob(this.ctx.db, next.id, { status: 'running', attempts: next.attempts + 1 });
    updateItemRow(this.ctx.db, next.itemId, { analysisStatus: 'running', analysisError: null });
    this.ctx.events.emit('analysis.started', { id: next.itemId, jobId: next.id, kind: next.kind });
    this.emitProgress(next.itemId, next.id, 'queued', 0, undefined, true);
    const onProgress: AnalysisProgress = (stage, percent, detail) =>
      this.emitProgress(next.itemId, next.id, stage, percent, detail);
    try {
      const item = getItemFilePathAndType(this.ctx.db, next.itemId);
      if (!item?.filePath) throw new Error('Item has no file to analyse.');
      if (this.stopped) {
        this.requeue(next.id, next.itemId);
        return;
      }
      switch (next.kind) {
        case 'video': {
          // Sound is measured first so the visual pass can choose frames that
          // line up with audio peaks. A broken audio track never blocks video.
          const audio = await analyzeAudio(this.ctx, next.itemId, item.filePath).catch(() => null);
          this.emitProgress(next.itemId, next.id, 'audio', 15);
          await analyzeVideo(this.ctx, next.itemId, item.filePath, audio, onProgress);
          break;
        }
        case 'image':
        case 'gif':
          onProgress('image', 10);
          await analyzeImage(this.ctx, next.itemId, item.filePath, next.kind);
          break;
        case 'pdf':
          onProgress('pdf', 10);
          await analyzePdf(this.ctx, next.itemId, item.filePath);
          break;
        default:
          updateItemRow(this.ctx.db, next.itemId, { analysisStatus: 'done' });
      }
      if (this.stopped) {
        this.requeue(next.id, next.itemId);
        return;
      }
      updateJob(this.ctx.db, next.id, { status: 'done', lastError: null });
      this.emitProgress(next.itemId, next.id, 'done', 100, undefined, true);
      this.ctx.events.emit('analysis.completed', { id: next.itemId, jobId: next.id });
      this.lastProgress.delete(next.id);
    } catch (error) {
      if (this.stopped) {
        this.requeue(next.id, next.itemId);
        return;
      }
      const message = describeError(error);
      const attempts = next.attempts + 1;
      if (attempts < MAX_ATTEMPTS) {
        updateJob(this.ctx.db, next.id, { status: 'pending', lastError: message });
        this.emitProgress(
          next.itemId,
          next.id,
          'retry',
          Math.round((attempts / MAX_ATTEMPTS) * 100),
          message,
          true,
        );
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
      this.lastProgress.delete(next.id);
    } finally {
      this.processing = false;
    }
    this.schedule(0);
  }
}
