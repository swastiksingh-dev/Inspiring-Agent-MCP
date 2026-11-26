import { promises as fs } from 'node:fs';
import { updateItemRow } from '../db/repos.js';
import type { AnalysisJson, CoreContext } from '../types.js';
import { analysisDir, toAbsolute } from '../core/items.js';
import { safeJoin } from '../core/paths.js';
import { writeAnalysis } from './image.js';

interface PdfDocument {
  numPages: number;
  destroy: () => Promise<void>;
}

/** Best-effort PDF page count. Failure is non-fatal (FR-ANALYSIS-03). */
export async function analyzePdf(
  ctx: CoreContext,
  itemId: string,
  relativeFilePath: string,
): Promise<void> {
  const source = toAbsolute(ctx, relativeFilePath) as string;
  const data = new Uint8Array(await fs.readFile(source));
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as {
    getDocument: (options: { data: Uint8Array; useSystemFonts: boolean }) => {
      promise: Promise<PdfDocument>;
    };
  };
  const document = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  const analysis: AnalysisJson = {
    sceneTimestamps: [],
    dominantColors: [],
    pageCount: document.numPages,
    analyzedAt: new Date().toISOString(),
    toolVersions: {},
  };
  await fs.mkdir(safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath)), { recursive: true });
  await writeAnalysis(ctx, relativeFilePath, analysis);
  await document.destroy();
  updateItemRow(ctx.db, itemId, {
    analysisStatus: 'done',
    analysisError: null,
    width: null,
    height: null,
  });
}
