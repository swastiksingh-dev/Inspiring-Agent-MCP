import { randomUUID } from 'node:crypto';
import {
  getLatestUnknownUsage,
  getUsageById,
  insertUsage,
  listUsage,
  updateUsageOutcome,
  updateUsagePurpose,
  usageStats,
} from '../db/repos.js';
import { AppError, type CoreContext, type Outcome, type UsageRow } from '../types.js';

export function logFetch(ctx: CoreContext, itemId: string, agentName: string): void {
  const row: UsageRow = {
    id: randomUUID(),
    itemId,
    agentName,
    purpose: '',
    outcome: 'unknown',
    createdAt: new Date().toISOString(),
  };
  insertUsage(ctx.db, row);
  ctx.events.emit('usage.logged', { id: row.id, itemId, agentName });
}

/** Update the latest unknown row for this item+agent, or insert a new one. */
export function logPurpose(
  ctx: CoreContext,
  itemId: string,
  agentName: string,
  purpose: string,
): { ok: true; usageId: string } {
  const existing = getLatestUnknownUsage(ctx.db, itemId, agentName);
  let usageId: string;
  if (existing) {
    updateUsagePurpose(ctx.db, existing.id, purpose);
    usageId = existing.id;
  } else {
    usageId = randomUUID();
    insertUsage(ctx.db, {
      id: usageId,
      itemId,
      agentName,
      purpose,
      outcome: 'unknown',
      createdAt: new Date().toISOString(),
    });
  }
  ctx.events.emit('usage.logged', { id: usageId, itemId, agentName });
  return { ok: true, usageId };
}

export function setUsageOutcome(ctx: CoreContext, id: string, outcome: Outcome): UsageRow {
  const row = getUsageById(ctx.db, id);
  if (!row) throw new AppError('NOT_FOUND', 404, `Usage entry '${id}' not found.`);
  updateUsageOutcome(ctx.db, id, outcome);
  ctx.events.emit('usage.logged', { id, itemId: row.itemId, outcome });
  return { ...row, outcome };
}

export function getUsageHistory(
  ctx: CoreContext,
  itemId: string,
): {
  rows: ReturnType<typeof listUsage>;
  stats: ReturnType<typeof usageStats>;
} {
  return { rows: listUsage(ctx.db, itemId), stats: usageStats(ctx.db, itemId) };
}
