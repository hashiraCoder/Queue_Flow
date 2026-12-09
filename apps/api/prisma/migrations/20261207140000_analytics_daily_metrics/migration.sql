-- Phase 8: Daily Analytics Rollups & Analytical Query Indexes

CREATE TABLE "daily_metrics" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "metric_date" DATE NOT NULL,
    "total_joined" INTEGER NOT NULL DEFAULT 0,
    "completed_count" INTEGER NOT NULL DEFAULT 0,
    "no_show_count" INTEGER NOT NULL DEFAULT 0,
    "cancelled_count" INTEGER NOT NULL DEFAULT 0,
    "aborted_count" INTEGER NOT NULL DEFAULT 0,
    "avg_wait_seconds" DOUBLE PRECISION,
    "p50_wait_seconds" DOUBLE PRECISION,
    "p90_wait_seconds" DOUBLE PRECISION,
    "p95_wait_seconds" DOUBLE PRECISION,
    "avg_service_duration_seconds" DOUBLE PRECISION,
    "eta_mae_seconds" DOUBLE PRECISION,
    "eta_sample_count" INTEGER NOT NULL DEFAULT 0,
    "sla_target_wait_seconds" INTEGER NOT NULL DEFAULT 900,
    "sla_met_count" INTEGER NOT NULL DEFAULT 0,
    "sla_measured_count" INTEGER NOT NULL DEFAULT 0,
    "total_serving_seconds" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_metrics_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "daily_metrics_organization_id_branch_id_service_id_metric_date_key"
ON "daily_metrics"("organization_id", "branch_id", "service_id", "metric_date");

CREATE INDEX "daily_metrics_organization_id_metric_date_idx"
ON "daily_metrics"("organization_id", "metric_date");

CREATE INDEX "daily_metrics_branch_id_metric_date_idx"
ON "daily_metrics"("branch_id", "metric_date");

ALTER TABLE "daily_metrics"
ADD CONSTRAINT "daily_metrics_organization_id_branch_id_service_id_fkey"
FOREIGN KEY ("organization_id", "branch_id", "service_id")
REFERENCES "services"("organization_id", "branch_id", "id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- Supporting indexes for peak-hour arrivals and counter utilization queries
CREATE INDEX "tickets_org_branch_joined_at_idx"
ON "tickets"("organization_id", "branch_id", "joined_at");

CREATE INDEX "service_records_org_counter_ended_at_idx"
ON "service_records"("organization_id", "counter_id", "ended_at");
