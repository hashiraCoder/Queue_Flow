import { getPrisma } from '../infrastructure/database/prisma.js';
import { createAnalyticsRepository } from '../modules/analytics/analytics.repository.js';
import { logger } from '../shared/logger.js';

/**
 * Idempotently aggregates yesterday through today (in each branch's local timezone via SQL)
 * so midnight boundary shifts across global timezones are always rolled into daily_metrics.
 */
export async function aggregateRecentDailyMetrics(slaWaitSeconds = 900): Promise<number> {
  const prisma = getPrisma();
  const repo = createAnalyticsRepository();
  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 3600_000);
  const tomorrow = new Date(now.getTime() + 24 * 3600_000);

  const from = twoDaysAgo.toISOString().slice(0, 10);
  const to = tomorrow.toISOString().slice(0, 10);

  const upsertedRows = await repo.upsertDailyMetricsRollups(prisma, {
    from,
    to,
    slaWaitSeconds,
  });

  logger.debug({ from, to, upsertedRows }, 'Completed daily_metrics rollup job');
  return upsertedRows;
}
