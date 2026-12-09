import type {
  AnalyticsCounterUtilizationDto,
  AnalyticsOverviewDto,
  AnalyticsPeakHoursDto,
  AnalyticsWaitingTimesDto,
  CapacityRecommendationDto,
  DailyMetricPointDto,
} from '@queueflow/shared-types';
import { getPrisma } from '../../infrastructure/database/prisma.js';
import { AppError } from '../../shared/errors.js';
import { computeCapacityRecommendation, computeRate, round2, round4 } from './analytics-math.js';
import {
  createAnalyticsRepository,
  type AnalyticsRepository,
  type DailySeriesRow,
} from './analytics.repository.js';
import type {
  AnalyticsFilterQuery,
  CounterUtilizationQuery,
  RecomputeDailyBody,
} from './analytics.schema.js';

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function resolveDateWindow(
  fromInput?: string,
  toInput?: string,
): {
  from: string;
  to: string;
  daysCount: number;
} {
  const now = new Date();
  const defaultTo = formatUtcDate(now);
  const sixDaysAgo = new Date(now.getTime() - 6 * 24 * 3600_000);
  const defaultFrom = formatUtcDate(sixDaysAgo);

  const from = fromInput ?? defaultFrom;
  const to = toInput ?? defaultTo;

  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs) || fromMs > toMs) {
    throw AppError.badRequest('Invalid analytics date range: "from" must be <= "to"');
  }

  const daysCount = Math.floor((toMs - fromMs) / (24 * 3600_000)) + 1;
  if (daysCount > 366) {
    throw AppError.badRequest('Analytics date window cannot exceed 366 days');
  }

  return { from, to, daysCount };
}

function mapDailyRow(row: DailySeriesRow): DailyMetricPointDto {
  return {
    date: row.metric_date,
    totalJoined: row.total_joined,
    completedCount: row.completed_count,
    noShowCount: row.no_show_count,
    cancelledCount: row.cancelled_count,
    abortedCount: row.aborted_count,
    avgWaitSeconds: row.avg_wait_seconds,
    p50WaitSeconds: row.p50_wait_seconds,
    p90WaitSeconds: row.p90_wait_seconds,
    p95WaitSeconds: row.p95_wait_seconds,
    avgServiceDurationSeconds: row.avg_service_duration_seconds,
    etaMaeSeconds: row.eta_mae_seconds,
    slaComplianceRate: computeRate(row.sla_met_count, row.sla_measured_count),
  };
}

export function createAnalyticsService(repo: AnalyticsRepository = createAnalyticsRepository()) {
  const prisma = getPrisma();

  return {
    async getOverview(
      filter: AnalyticsFilterQuery,
      scopedBranchId: string | null,
    ): Promise<AnalyticsOverviewDto> {
      const { from, to, daysCount } = resolveDateWindow(filter.from, filter.to);
      const effectiveBranchId = scopedBranchId ?? filter.branchId ?? null;
      const window = {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        serviceId: filter.serviceId ?? null,
        from,
        to,
        slaWaitSeconds: filter.slaWaitSeconds,
      };

      const [overall, dailyRows, capacityInputs, visitTypeRows, feedbackRow] = await Promise.all([
        repo.getOverallSummary(prisma, window),
        repo.getDailySeries(prisma, window),
        repo.getCapacityInputs(prisma, window),
        repo.getVisitTypeBreakdown(prisma, window),
        repo.getFeedbackSummary(prisma, window),
      ]);

      const terminalCount =
        overall.completed_count +
        overall.no_show_count +
        overall.cancelled_count +
        overall.aborted_count;
      const windowHours = daysCount * 24;

      const recommendations: CapacityRecommendationDto[] = capacityInputs.map((row) => {
        const avgDuration =
          row.measured_avg_duration_seconds ??
          (row.ewma_duration_seconds > 0
            ? row.ewma_duration_seconds
            : row.default_duration_seconds);
        const calc = computeCapacityRecommendation({
          totalJoinedInWindow: row.total_joined,
          windowHours,
          avgServiceDurationSeconds: avgDuration,
          eligibleCountersCount: row.eligible_counters_count,
          onlineCountersCount: row.online_counters_count,
          targetUtilization: filter.targetUtilization,
        });

        return {
          branchId: row.branch_id,
          branchName: row.branch_name,
          serviceId: row.service_id,
          serviceCode: row.service_code,
          serviceName: row.service_name,
          totalJoinedInWindow: row.total_joined,
          arrivalRatePerHour: calc.arrivalRatePerHour,
          avgServiceDurationSeconds: round2(avgDuration),
          eligibleCountersCount: row.eligible_counters_count,
          onlineCountersCount: row.online_counters_count,
          offeredLoadErlangs: calc.offeredLoadErlangs,
          utilizationRatio: calc.utilizationRatio,
          recommendedCounters: calc.recommendedCounters,
          status: calc.status,
        };
      });

      return {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        serviceId: filter.serviceId ?? null,
        from,
        to,
        slaWaitSeconds: filter.slaWaitSeconds,
        targetUtilization: filter.targetUtilization,
        summary: {
          totalJoined: overall.total_joined,
          completedCount: overall.completed_count,
          noShowCount: overall.no_show_count,
          cancelledCount: overall.cancelled_count,
          abortedCount: overall.aborted_count,
          activeWaitingCount: overall.active_waiting_count,
          throughputPerHour: round2(overall.completed_count / windowHours),
          avgWaitSeconds: overall.avg_wait_seconds,
          p50WaitSeconds: overall.p50_wait_seconds,
          p90WaitSeconds: overall.p90_wait_seconds,
          p95WaitSeconds: overall.p95_wait_seconds,
          avgServiceDurationSeconds: overall.avg_service_duration_seconds,
          etaMaeSeconds: overall.eta_mae_seconds,
          slaComplianceRate: computeRate(overall.sla_met_count, overall.sla_measured_count),
          noShowRate: computeRate(overall.no_show_count, terminalCount),
          abandonmentRate: computeRate(
            overall.cancelled_count + overall.aborted_count,
            terminalCount,
          ),
          completionRate: computeRate(overall.completed_count, terminalCount),
        },
        dailySeries: dailyRows.map(mapDailyRow),
        recommendations,
        visitTypeBreakdown: visitTypeRows.map((row) => ({
          visitType: row.visit_type,
          count: row.count,
          completedCount: row.completed_count,
        })),
        feedbackSummary: {
          averageRating: feedbackRow.average_rating,
          sampleCount: feedbackRow.sample_count,
        },
      };
    },

    async getWaitingTimes(
      filter: AnalyticsFilterQuery,
      scopedBranchId: string | null,
    ): Promise<AnalyticsWaitingTimesDto> {
      const { from, to } = resolveDateWindow(filter.from, filter.to);
      const effectiveBranchId = scopedBranchId ?? filter.branchId ?? null;
      const window = {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        serviceId: filter.serviceId ?? null,
        from,
        to,
        slaWaitSeconds: filter.slaWaitSeconds,
      };

      const [dailyRows, byServiceRows] = await Promise.all([
        repo.getDailySeries(prisma, window),
        repo.getServiceWaitBreakdown(prisma, window),
      ]);

      return {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        serviceId: filter.serviceId ?? null,
        from,
        to,
        slaWaitSeconds: filter.slaWaitSeconds,
        dailyTrends: dailyRows.map(mapDailyRow),
        byService: byServiceRows.map((row) => ({
          serviceId: row.service_id,
          serviceCode: row.service_code,
          serviceName: row.service_name,
          branchName: row.branch_name,
          sampleCount: row.sample_count,
          avgWaitSeconds: row.avg_wait_seconds,
          p50WaitSeconds: row.p50_wait_seconds,
          p90WaitSeconds: row.p90_wait_seconds,
          p95WaitSeconds: row.p95_wait_seconds,
          avgServiceDurationSeconds: row.avg_service_duration_seconds,
          etaMaeSeconds: row.eta_mae_seconds,
          slaComplianceRate: computeRate(row.sla_met_count, row.sla_measured_count),
        })),
      };
    },

    async getPeakHours(
      filter: AnalyticsFilterQuery,
      scopedBranchId: string | null,
    ): Promise<AnalyticsPeakHoursDto> {
      const { from, to } = resolveDateWindow(filter.from, filter.to);
      const effectiveBranchId = scopedBranchId ?? filter.branchId ?? null;
      const rows = await repo.getPeakHours(prisma, {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        serviceId: filter.serviceId ?? null,
        from,
        to,
        slaWaitSeconds: filter.slaWaitSeconds,
      });

      const byHour = new Map(rows.map((r) => [r.hour, r]));
      const hours = Array.from({ length: 24 }, (_, hour) => {
        const hit = byHour.get(hour);
        return {
          hour,
          hourLabel: `${String(hour).padStart(2, '0')}:00`,
          arrivals: hit?.arrivals ?? 0,
          completedCount: hit?.completed_count ?? 0,
          noShowCount: hit?.no_show_count ?? 0,
          avgWaitSeconds: hit?.avg_wait_seconds ?? null,
        };
      });

      return {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        serviceId: filter.serviceId ?? null,
        from,
        to,
        hours,
      };
    },

    async getCounterUtilization(
      filter: CounterUtilizationQuery,
      scopedBranchId: string | null,
    ): Promise<AnalyticsCounterUtilizationDto> {
      const { from, to, daysCount } = resolveDateWindow(filter.from, filter.to);
      const effectiveBranchId = scopedBranchId ?? filter.branchId ?? null;
      const windowSeconds = Math.round(daysCount * filter.operatingHoursPerDay * 3600);

      const rows = await repo.getCounterUtilization(prisma, {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        from,
        to,
      });

      return {
        organizationId: filter.organizationId,
        branchId: effectiveBranchId,
        from,
        to,
        windowSeconds,
        counters: rows.map((row) => ({
          counterId: row.counter_id,
          counterName: row.counter_name,
          branchId: row.branch_id,
          branchName: row.branch_name,
          status: row.status,
          ticketsServed: row.tickets_served,
          totalServingSeconds: row.total_serving_seconds,
          avgServiceDurationSeconds: row.avg_service_duration_seconds,
          utilizationRatio:
            windowSeconds > 0 ? round4(Math.min(1, row.total_serving_seconds / windowSeconds)) : 0,
        })),
      };
    },

    async recomputeDailyMetrics(
      body: RecomputeDailyBody,
    ): Promise<{ upsertedRows: number; from: string; to: string }> {
      const { from, to } = resolveDateWindow(body.from, body.to);
      const upsertedRows = await repo.upsertDailyMetricsRollups(prisma, {
        organizationId: body.organizationId,
        from,
        to,
        slaWaitSeconds: body.slaWaitSeconds,
      });
      return { upsertedRows, from, to };
    },
  };
}

export type AnalyticsService = ReturnType<typeof createAnalyticsService>;
