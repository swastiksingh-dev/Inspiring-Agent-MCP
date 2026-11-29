import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { updateItemRow } from '../db/repos.js';
import type { AnalysisJson, CoreContext } from '../types.js';
import { toAbsolute } from '../core/items.js';
import { withCleanAnalysis, withTimeout, writeAnalysis } from './image.js';

interface PdfPage {
  getViewport: (params: { scale: number }) => { width: number; height: number };
  render: (params: {
    canvasContext: unknown;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void> };
  cleanup?: () => void;
}

interface PdfDocument {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPage>;
  destroy?: () => Promise<void>;
}

interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  destroy?: () => Promise<void>;
}

/** Resolve a soft failure instead of rejecting — used only for preview extras. */
async function softStep<T>(
  work: Promise<T>,
  ms: number,
): Promise<{ ok: true; value: T } | { ok: false; reason: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve({ ok: false, reason: `timed out after ${ms} ms` }),
      ms,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve({ ok: true, value });
      },
      (error: unknown) => {
        clearTimeout(timer);
        resolve({ ok: false, reason: error instanceof Error ? error.message : String(error) });
      },
    );
  });
}

/** Best-effort PDF page count and first-page preview (FR-ANALYSIS-03). */
export async function analyzePdf(
  ctx: CoreContext,
  itemId: string,
  relativeFilePath: string,
): Promise<void> {
  await withCleanAnalysis(
    ctx,
    relativeFilePath,
    { files: ['thumb.jpg', 'analysis.json'] },
    async (outputDir) => {
      const source = toAbsolute(ctx, relativeFilePath) as string;
      const stat = await withTimeout(fs.stat(source), 10_000, 'PDF stat');
      // pdfjs needs the whole file in memory; refuse oversized PDFs so the
      // single analysis worker can never be hung or OOM-killed by one item.
      if (stat.size > 512 * 1024 * 1024) {
        throw new Error(
          'PDF is over the 512 MB preview limit. The file is saved; analysis was skipped.',
        );
      }
      const data = new Uint8Array(await withTimeout(fs.readFile(source), 60_000, 'PDF read'));
      const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as {
        getDocument: (options: {
          data: Uint8Array;
          useSystemFonts: boolean;
          disableFontFace: boolean;
        }) => PdfLoadingTask;
      };
      const task = pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true });
      let document: PdfDocument;
      try {
        document = await withTimeout(task.promise, 60_000, 'PDF open');
      } catch (error) {
        await task.destroy?.().catch(() => undefined);
        throw error;
      }
      try {
        const notes: string[] = [];
        // Multi-page PDFs are deliberately limited to page 1: only its count
        // and preview are useful to an agent, and loading every page can hang.
        const analysis: AnalysisJson = {
          sceneTimestamps: [],
          dominantColors: [],
          pageCount: document.numPages,
          analyzedAt: new Date().toISOString(),
          toolVersions: {},
        };
        const preview = await softStep(
          (async () => {
            const page = await document.getPage(1);
            try {
              const viewport = page.getViewport({ scale: 1.5 });
              // Canvas is optional and loaded by name so the type checker does
              // not require an undeclared dependency. No canvas => no fake thumb.
              const specifier = '@napi-rs/canvas';
              const canvasModule = (await import(specifier)) as unknown as {
                createCanvas: (
                  width: number,
                  height: number,
                ) => {
                  getContext: (kind: '2d') => unknown;
                  toBuffer: (format: string) => Buffer;
                };
              };
              const canvas = canvasModule.createCanvas(
                Math.max(1, Math.ceil(viewport.width)),
                Math.max(1, Math.ceil(viewport.height)),
              );
              const context = canvas.getContext('2d');
              await page.render({ canvasContext: context, viewport }).promise;
              const png = canvas.toBuffer('image/png');
              await sharp(png)
                .resize({ width: 640, withoutEnlargement: true })
                .jpeg({ quality: 80 })
                .toFile(path.join(outputDir, 'thumb.jpg'));
            } finally {
              page.cleanup?.();
            }
          })(),
          60_000,
        );
        if (!preview.ok) {
          analysis.pdfThumbError = preview.reason;
          notes.push('First-page preview unavailable; page count only.');
        }
        if (notes.length) analysis.notes = notes;
        await writeAnalysis(ctx, relativeFilePath, analysis);
        updateItemRow(ctx.db, itemId, {
          analysisStatus: 'done',
          analysisError: null,
          width: null,
          height: null,
        });
      } finally {
        // pdfjs 6.x exposes destroy() on the loading task, not the document.
        await task.destroy?.().catch(() => undefined);
      }
    },
  );
}
