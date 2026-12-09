import type { CounterStatus } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export interface AnalyticsQueryWindow {
  organizationId: string;
  branchId: string | null;
  serviceId: string | null;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  slaWaitSeconds: number;
}

export interface OverallSummaryRow {
  total_joined: number;
  completed_count: number;
  no_show_count: number;
  cancelled_count: number;
  aborted_count: number;
  active_waiting_count: number;
  avg_wait_seconds: number | null;
  p50_wait_seconds: number | null;
  p90_wait_seconds: number | null;
  p95_wait_seconds: number | null;
  avg_service_duration_seconds: number | null;
  eta_mae_seconds: number | null;
  sla_met_count: number;
  sla_measured_count: number;
}

export interface DailySeriesRow {
  metric_date: string;
  total_joined: number;
  completed_count: number;
  no_show_count: number;
  cancelled_count: number;
  aborted_count: number;
  avg_wait_seconds: number | null;
  p50_wait_seconds: number | null;
  p90_wait_seconds: number | null;
  p95_wait_seconds: number | null;
  avg_service_duration_seconds: number | null;
  eta_mae_seconds: number | null;
  sla_met_count: number;
  sla_measured_count: number;
}

export interface ServiceWaitRow {
  service_id: string;
  service_code: string;
  service_name: string;
  branch_name: string;
  sample_count: number;
  avg_wait_seconds: number | null;
  p50_wait_seconds: number | null;
  p90_wait_seconds: number | null;
  p95_wait_seconds: number | null;
  avg_service_duration_seconds: number | null;
  eta_mae_seconds: number | null;
  sla_met_count: number;
  sla_measured_count: number;
}

export interface PeakHourRow {
  hour: number;
  arrivals: number;
  completed_count: number;
  no_show_count: number;
  avg_wait_seconds: number | null;
}

export interface CounterUtilizationRow {
  counter_id: string;
  counter_name: string;
  branch_id: string;
  branch_name: string;
  status: CounterStatus;
  tickets_served: number;
  total_serving_seconds: number;
  avg_service_duration_seconds: number | null;
}

export interface CapacityInputRow {
  branch_id: string;
  branch_name: string;
  service_id: string;
  service_code: string;
  service_name: string;
  default_duration_seconds: number;
  ewma_duration_seconds: number;
  total_joined: number;
  measured_avg_duration_seconds: number | null;
  eligible_counters_count: number;
  online_counters_count: number;
}

export interface VisitTypeBreakdownRow {
  visit_type: 'WALK_IN' | 'APPOINTMENT' | 'STAFF_ASSISTED' | 'KIOSK';
  count: number;
  completed_count: number;
}

export interface FeedbackSummaryRow {
  average_rating: number | null;
  sample_count: number;
}

export function createAnalyticsRepository() {
  return {
    async getOverallSummary(db: DbClient, w: AnalyticsQueryWindow): Promise<OverallSummaryRow> {
      const rows = await db.$queryRaw<OverallSummaryRow[]>`
        WITH scoped_tickets AS (
          SELECT
            t.id,
            t.status,
            sr.wait_duration_seconds,
            sr.service_duration_seconds,
            sr.serving_started_at,
            sr.estimated_service_at,
            sr.final_status
          FROM tickets t
          INNER JOIN branches b
            ON b.organization_id = t.organization_id AND b.id = t.branch_id
          LEFT JOIN service_records sr
            ON sr.organization_id = t.organization_id AND sr.ticket_id = t.id
          WHERE t.organization_id = ${w.organizationId}::uuid
            AND (${w.branchId}::uuid IS NULL OR t.branch_id = ${w.branchId}::uuid)
            AND (${w.serviceId}::uuid IS NULL OR t.service_id = ${w.serviceId}::uuid)
            AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
            AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
        )
        SELECT
          COUNT(*)::int AS total_joined,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count,
          COUNT(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_show_count,
          COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_count,
          COUNT(*) FILTER (WHERE status = 'ABORTED')::int AS aborted_count,
          COUNT(*) FILTER (WHERE status = 'WAITING')::int AS active_waiting_count,
          ROUND(AVG(wait_duration_seconds)::numeric, 2)::double precision AS avg_wait_seconds,
          ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY wait_duration_seconds) FILTER (WHERE wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p50_wait_seconds,
          ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY wait_duration_seconds) FILTER (WHERE wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p90_wait_seconds,
          ROUND((PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY wait_duration_seconds) FILTER (WHERE wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p95_wait_seconds,
          ROUND(AVG(service_duration_seconds) FILTER (WHERE final_status = 'COMPLETED' AND service_duration_seconds IS NOT NULL)::numeric, 2)::double precision AS avg_service_duration_seconds,
          ROUND(AVG(ABS(EXTRACT(EPOCH FROM (serving_started_at - estimated_service_at)))) FILTER (WHERE final_status = 'COMPLETED' AND serving_started_at IS NOT NULL AND estimated_service_at IS NOT NULL)::numeric, 2)::double precision AS eta_mae_seconds,
          COUNT(*) FILTER (WHERE wait_duration_seconds IS NOT NULL AND wait_duration_seconds <= ${w.slaWaitSeconds})::int AS sla_met_count,
          COUNT(*) FILTER (WHERE wait_duration_seconds IS NOT NULL)::int AS sla_measured_count
        FROM scoped_tickets
      `;

      return (
        rows[0] ?? {
          total_joined: 0,
          completed_count: 0,
          no_show_count: 0,
          cancelled_count: 0,
          aborted_count: 0,
          active_waiting_count: 0,
          avg_wait_seconds: null,
          p50_wait_seconds: null,
          p90_wait_seconds: null,
          p95_wait_seconds: null,
          avg_service_duration_seconds: null,
          eta_mae_seconds: null,
          sla_met_count: 0,
          sla_measured_count: 0,
        }
      );
    },

    getDailySeries(db: DbClient, w: AnalyticsQueryWindow): Promise<DailySeriesRow[]> {
      return db.$queryRaw<DailySeriesRow[]>`
        SELECT
          TO_CHAR((t.joined_at AT TIME ZONE b.timezone)::date, 'YYYY-MM-DD') AS metric_date,
          COUNT(*)::int AS total_joined,
          COUNT(*) FILTER (WHERE t.status = 'COMPLETED')::int AS completed_count,
          COUNT(*) FILTER (WHERE t.status = 'NO_SHOW')::int AS no_show_count,
          COUNT(*) FILTER (WHERE t.status = 'CANCELLED')::int AS cancelled_count,
          COUNT(*) FILTER (WHERE t.status = 'ABORTED')::int AS aborted_count,
          ROUND(AVG(sr.wait_duration_seconds)::numeric, 2)::double precision AS avg_wait_seconds,
          ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p50_wait_seconds,
          ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p90_wait_seconds,
          ROUND((PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p95_wait_seconds,
          ROUND(AVG(sr.service_duration_seconds) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.service_duration_seconds IS NOT NULL)::numeric, 2)::double precision AS avg_service_duration_seconds,
          ROUND(AVG(ABS(EXTRACT(EPOCH FROM (sr.serving_started_at - sr.estimated_service_at)))) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.serving_started_at IS NOT NULL AND sr.estimated_service_at IS NOT NULL)::numeric, 2)::double precision AS eta_mae_seconds,
          COUNT(*) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL AND sr.wait_duration_seconds <= ${w.slaWaitSeconds})::int AS sla_met_count,
          COUNT(*) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL)::int AS sla_measured_count
        FROM tickets t
        INNER JOIN branches b
          ON b.organization_id = t.organization_id AND b.id = t.branch_id
        LEFT JOIN service_records sr
          ON sr.organization_id = t.organization_id AND sr.ticket_id = t.id
        WHERE t.organization_id = ${w.organizationId}::uuid
          AND (${w.branchId}::uuid IS NULL OR t.branch_id = ${w.branchId}::uuid)
          AND (${w.serviceId}::uuid IS NULL OR t.service_id = ${w.serviceId}::uuid)
          AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
          AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
        GROUP BY (t.joined_at AT TIME ZONE b.timezone)::date
        ORDER BY (t.joined_at AT TIME ZONE b.timezone)::date ASC
      `;
    },

    getServiceWaitBreakdown(db: DbClient, w: AnalyticsQueryWindow): Promise<ServiceWaitRow[]> {
      return db.$queryRaw<ServiceWaitRow[]>`
        SELECT
          s.id AS service_id,
          s.code AS service_code,
          s.name AS service_name,
          b.name AS branch_name,
          COUNT(t.id)::int AS sample_count,
          ROUND(AVG(sr.wait_duration_seconds)::numeric, 2)::double precision AS avg_wait_seconds,
          ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p50_wait_seconds,
          ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p90_wait_seconds,
          ROUND((PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p95_wait_seconds,
          ROUND(AVG(sr.service_duration_seconds) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.service_duration_seconds IS NOT NULL)::numeric, 2)::double precision AS avg_service_duration_seconds,
          ROUND(AVG(ABS(EXTRACT(EPOCH FROM (sr.serving_started_at - sr.estimated_service_at)))) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.serving_started_at IS NOT NULL AND sr.estimated_service_at IS NOT NULL)::numeric, 2)::double precision AS eta_mae_seconds,
          COUNT(*) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL AND sr.wait_duration_seconds <= ${w.slaWaitSeconds})::int AS sla_met_count,
          COUNT(*) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL)::int AS sla_measured_count
        FROM services s
        INNER JOIN branches b
          ON b.organization_id = s.organization_id AND b.id = s.branch_id
        LEFT JOIN tickets t
          ON t.organization_id = s.organization_id
          AND t.service_id = s.id
          AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
          AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
        LEFT JOIN service_records sr
          ON sr.organization_id = t.organization_id AND sr.ticket_id = t.id
        WHERE s.organization_id = ${w.organizationId}::uuid
          AND (${w.branchId}::uuid IS NULL OR s.branch_id = ${w.branchId}::uuid)
          AND (${w.serviceId}::uuid IS NULL OR s.id = ${w.serviceId}::uuid)
        GROUP BY s.id, s.code, s.name, b.name
        ORDER BY b.name ASC, s.code ASC
      `;
    },

    getPeakHours(db: DbClient, w: AnalyticsQueryWindow): Promise<PeakHourRow[]> {
      return db.$queryRaw<PeakHourRow[]>`
        SELECT
          EXTRACT(HOUR FROM (t.joined_at AT TIME ZONE b.timezone))::int AS hour,
          COUNT(*)::int AS arrivals,
          COUNT(*) FILTER (WHERE t.status = 'COMPLETED')::int AS completed_count,
          COUNT(*) FILTER (WHERE t.status = 'NO_SHOW')::int AS no_show_count,
          ROUND(AVG(sr.wait_duration_seconds)::numeric, 2)::double precision AS avg_wait_seconds
        FROM tickets t
        INNER JOIN branches b
          ON b.organization_id = t.organization_id AND b.id = t.branch_id
        LEFT JOIN service_records sr
          ON sr.organization_id = t.organization_id AND sr.ticket_id = t.id
        WHERE t.organization_id = ${w.organizationId}::uuid
          AND (${w.branchId}::uuid IS NULL OR t.branch_id = ${w.branchId}::uuid)
          AND (${w.serviceId}::uuid IS NULL OR t.service_id = ${w.serviceId}::uuid)
          AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
          AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
        GROUP BY EXTRACT(HOUR FROM (t.joined_at AT TIME ZONE b.timezone))::int
        ORDER BY hour ASC
      `;
    },

    getCounterUtilization(
      db: DbClient,
      params: { organizationId: string; branchId: string | null; from: string; to: string },
    ): Promise<CounterUtilizationRow[]> {
      return db.$queryRaw<CounterUtilizationRow[]>`
        SELECT
          c.id AS counter_id,
          c.name AS counter_name,
          b.id AS branch_id,
          b.name AS branch_name,
          c.status AS status,
          COUNT(sr.id) FILTER (WHERE sr.final_status = 'COMPLETED')::int AS tickets_served,
          COALESCE(SUM(sr.service_duration_seconds) FILTER (WHERE sr.service_duration_seconds IS NOT NULL), 0)::int AS total_serving_seconds,
          ROUND(AVG(sr.service_duration_seconds) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.service_duration_seconds IS NOT NULL)::numeric, 2)::double precision AS avg_service_duration_seconds
        FROM counters c
        INNER JOIN branches b
          ON b.organization_id = c.organization_id AND b.id = c.branch_id
        LEFT JOIN service_records sr
          ON sr.organization_id = c.organization_id
          AND sr.counter_id = c.id
          AND (sr.ended_at AT TIME ZONE b.timezone)::date >= ${params.from}::date
          AND (sr.ended_at AT TIME ZONE b.timezone)::date <= ${params.to}::date
        WHERE c.organization_id = ${params.organizationId}::uuid
          AND (${params.branchId}::uuid IS NULL OR c.branch_id = ${params.branchId}::uuid)
          AND c.is_active = true
        GROUP BY c.id, c.name, b.id, b.name, c.status
        ORDER BY b.name ASC, c.name ASC
      `;
    },

    getCapacityInputs(db: DbClient, w: AnalyticsQueryWindow): Promise<CapacityInputRow[]> {
      return db.$queryRaw<CapacityInputRow[]>`
        SELECT
          b.id AS branch_id,
          b.name AS branch_name,
          s.id AS service_id,
          s.code AS service_code,
          s.name AS service_name,
          s.default_duration_seconds AS default_duration_seconds,
          s.ewma_duration_seconds AS ewma_duration_seconds,
          (
            SELECT COUNT(*)::int
            FROM tickets t
            WHERE t.organization_id = s.organization_id
              AND t.service_id = s.id
              AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
              AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
          ) AS total_joined,
          (
            SELECT AVG(sr.service_duration_seconds)::double precision
            FROM service_records sr
            INNER JOIN tickets t
              ON t.organization_id = sr.organization_id AND t.id = sr.ticket_id
            WHERE sr.organization_id = s.organization_id
              AND sr.service_id = s.id
              AND sr.final_status = 'COMPLETED'
              AND sr.service_duration_seconds IS NOT NULL
              AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
              AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
          ) AS measured_avg_duration_seconds,
          (
            SELECT COUNT(DISTINCT c.id)::int
            FROM counters c
            LEFT JOIN counter_services cs
              ON cs.organization_id = c.organization_id
              AND cs.branch_id = c.branch_id
              AND cs.counter_id = c.id
            WHERE c.organization_id = s.organization_id
              AND c.branch_id = s.branch_id
              AND c.is_active = true
              AND (c.active_service_id = s.id OR cs.service_id = s.id)
          ) AS eligible_counters_count,
          (
            SELECT COUNT(DISTINCT c.id)::int
            FROM counters c
            WHERE c.organization_id = s.organization_id
              AND c.branch_id = s.branch_id
              AND c.is_active = true
              AND c.active_service_id = s.id
              AND c.status IN ('AVAILABLE', 'BUSY')
          ) AS online_counters_count
        FROM services s
        INNER JOIN branches b
          ON b.organization_id = s.organization_id AND b.id = s.branch_id
        WHERE s.organization_id = ${w.organizationId}::uuid
          AND (${w.branchId}::uuid IS NULL OR s.branch_id = ${w.branchId}::uuid)
          AND (${w.serviceId}::uuid IS NULL OR s.id = ${w.serviceId}::uuid)
          AND s.is_active = true
        ORDER BY b.name ASC, s.code ASC
      `;
    },

    async upsertDailyMetricsRollups(
      db: DbClient,
      params: {
        organizationId?: string | null;
        from: string;
        to: string;
        slaWaitSeconds: number;
      },
    ): Promise<number> {
      const affected = await db.$executeRaw`
        INSERT INTO daily_metrics (
          id,
          organization_id,
          branch_id,
          service_id,
          metric_date,
          total_joined,
          completed_count,
          no_show_count,
          cancelled_count,
          aborted_count,
          avg_wait_seconds,
          p50_wait_seconds,
          p90_wait_seconds,
          p95_wait_seconds,
          avg_service_duration_seconds,
          eta_mae_seconds,
          eta_sample_count,
          sla_target_wait_seconds,
          sla_met_count,
          sla_measured_count,
          total_serving_seconds,
          created_at,
          updated_at
        )
        SELECT
          gen_random_uuid(),
          t.organization_id,
          t.branch_id,
          t.service_id,
          (t.joined_at AT TIME ZONE b.timezone)::date AS metric_date,
          COUNT(*)::int AS total_joined,
          COUNT(*) FILTER (WHERE t.status = 'COMPLETED')::int AS completed_count,
          COUNT(*) FILTER (WHERE t.status = 'NO_SHOW')::int AS no_show_count,
          COUNT(*) FILTER (WHERE t.status = 'CANCELLED')::int AS cancelled_count,
          COUNT(*) FILTER (WHERE t.status = 'ABORTED')::int AS aborted_count,
          ROUND(AVG(sr.wait_duration_seconds)::numeric, 2)::double precision AS avg_wait_seconds,
          ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p50_wait_seconds,
          ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p90_wait_seconds,
          ROUND((PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY sr.wait_duration_seconds) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL))::numeric, 2)::double precision AS p95_wait_seconds,
          ROUND(AVG(sr.service_duration_seconds) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.service_duration_seconds IS NOT NULL)::numeric, 2)::double precision AS avg_service_duration_seconds,
          ROUND(AVG(ABS(EXTRACT(EPOCH FROM (sr.serving_started_at - sr.estimated_service_at)))) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.serving_started_at IS NOT NULL AND sr.estimated_service_at IS NOT NULL)::numeric, 2)::double precision AS eta_mae_seconds,
          COUNT(*) FILTER (WHERE sr.final_status = 'COMPLETED' AND sr.serving_started_at IS NOT NULL AND sr.estimated_service_at IS NOT NULL)::int AS eta_sample_count,
          ${params.slaWaitSeconds}::int AS sla_target_wait_seconds,
          COUNT(*) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL AND sr.wait_duration_seconds <= ${params.slaWaitSeconds})::int AS sla_met_count,
          COUNT(*) FILTER (WHERE sr.wait_duration_seconds IS NOT NULL)::int AS sla_measured_count,
          COALESCE(SUM(sr.service_duration_seconds) FILTER (WHERE sr.service_duration_seconds IS NOT NULL), 0)::int AS total_serving_seconds,
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        FROM tickets t
        INNER JOIN branches b
          ON b.organization_id = t.organization_id AND b.id = t.branch_id
        LEFT JOIN service_records sr
          ON sr.organization_id = t.organization_id AND sr.ticket_id = t.id
        WHERE (${params.organizationId ?? null}::uuid IS NULL OR t.organization_id = ${params.organizationId ?? null}::uuid)
          AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${params.from}::date
          AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${params.to}::date
        GROUP BY t.organization_id, t.branch_id, t.service_id, (t.joined_at AT TIME ZONE b.timezone)::date
        ON CONFLICT (organization_id, branch_id, service_id, metric_date)
        DO UPDATE SET
          total_joined = EXCLUDED.total_joined,
          completed_count = EXCLUDED.completed_count,
          no_show_count = EXCLUDED.no_show_count,
          cancelled_count = EXCLUDED.cancelled_count,
          aborted_count = EXCLUDED.aborted_count,
          avg_wait_seconds = EXCLUDED.avg_wait_seconds,
          p50_wait_seconds = EXCLUDED.p50_wait_seconds,
          p90_wait_seconds = EXCLUDED.p90_wait_seconds,
          p95_wait_seconds = EXCLUDED.p95_wait_seconds,
          avg_service_duration_seconds = EXCLUDED.avg_service_duration_seconds,
          eta_mae_seconds = EXCLUDED.eta_mae_seconds,
          eta_sample_count = EXCLUDED.eta_sample_count,
          sla_target_wait_seconds = EXCLUDED.sla_target_wait_seconds,
          sla_met_count = EXCLUDED.sla_met_count,
          sla_measured_count = EXCLUDED.sla_measured_count,
          total_serving_seconds = EXCLUDED.total_serving_seconds,
          updated_at = CURRENT_TIMESTAMP
      `;

      return Number(affected);
    },

    getVisitTypeBreakdown(db: DbClient, w: AnalyticsQueryWindow): Promise<VisitTypeBreakdownRow[]> {
      return db.$queryRaw<VisitTypeBreakdownRow[]>`
        SELECT
          t.visit_type,
          COUNT(*)::int AS count,
          COUNT(*) FILTER (WHERE t.status = 'COMPLETED')::int AS completed_count
        FROM tickets t
        INNER JOIN branches b
          ON b.organization_id = t.organization_id AND b.id = t.branch_id
        WHERE t.organization_id = ${w.organizationId}::uuid
          AND (${w.branchId}::uuid IS NULL OR t.branch_id = ${w.branchId}::uuid)
          AND (${w.serviceId}::uuid IS NULL OR t.service_id = ${w.serviceId}::uuid)
          AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
          AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
        GROUP BY t.visit_type
        ORDER BY COUNT(*) DESC, t.visit_type ASC
      `;
    },

    async getFeedbackSummary(db: DbClient, w: AnalyticsQueryWindow): Promise<FeedbackSummaryRow> {
      const rows = await db.$queryRaw<FeedbackSummaryRow[]>`
        SELECT
          ROUND(AVG(t.feedback_rating)::numeric, 2)::double precision AS average_rating,
          COUNT(t.feedback_rating)::int AS sample_count
        FROM tickets t
        INNER JOIN branches b
          ON b.organization_id = t.organization_id AND b.id = t.branch_id
        WHERE t.organization_id = ${w.organizationId}::uuid
          AND (${w.branchId}::uuid IS NULL OR t.branch_id = ${w.branchId}::uuid)
          AND (${w.serviceId}::uuid IS NULL OR t.service_id = ${w.serviceId}::uuid)
          AND (t.joined_at AT TIME ZONE b.timezone)::date >= ${w.from}::date
          AND (t.joined_at AT TIME ZONE b.timezone)::date <= ${w.to}::date
      `;
      return rows[0] ?? { average_rating: null, sample_count: 0 };
    },
  };
}

export type AnalyticsRepository = ReturnType<typeof createAnalyticsRepository>;
