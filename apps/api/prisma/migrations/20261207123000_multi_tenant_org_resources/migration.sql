-- Phase 3: Multi-tenant organization hierarchy, branches, services, counters, counter_services, audit_logs

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "address" VARCHAR(320),
    "operating_hours" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "default_duration_seconds" INTEGER NOT NULL DEFAULT 300,
    "ewma_duration_seconds" DOUBLE PRECISION NOT NULL DEFAULT 300,
    "ewma_alpha" DOUBLE PRECISION NOT NULL DEFAULT 0.2,
    "no_show_grace_seconds" INTEGER NOT NULL DEFAULT 180,
    "allow_rejoin_on_no_show" BOOLEAN NOT NULL DEFAULT false,
    "max_queue_capacity" INTEGER,
    "one_active_ticket_per_customer" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "counters" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "status" "CounterStatus" NOT NULL DEFAULT 'OFFLINE',
    "active_service_id" UUID,
    "assigned_operator_user_id" UUID,
    "break_requested" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "counter_services" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "counter_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "actor_user_id" UUID,
    "action" VARCHAR(120) NOT NULL,
    "resource_type" VARCHAR(64) NOT NULL,
    "resource_id" UUID,
    "metadata" JSONB,
    "request_id" VARCHAR(128),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branches_slug_key" ON "branches"("slug");
CREATE INDEX "branches_organization_id_idx" ON "branches"("organization_id");
CREATE UNIQUE INDEX "branches_organization_id_id_key" ON "branches"("organization_id", "id");

-- CreateIndex
CREATE INDEX "services_organization_id_branch_id_idx" ON "services"("organization_id", "branch_id");
CREATE UNIQUE INDEX "services_organization_id_id_key" ON "services"("organization_id", "id");
CREATE UNIQUE INDEX "services_organization_id_branch_id_id_key" ON "services"("organization_id", "branch_id", "id");
CREATE UNIQUE INDEX "services_branch_id_code_key" ON "services"("branch_id", "code");

-- CreateIndex
CREATE INDEX "counters_organization_id_branch_id_idx" ON "counters"("organization_id", "branch_id");
CREATE UNIQUE INDEX "counters_organization_id_branch_id_id_key" ON "counters"("organization_id", "branch_id", "id");
CREATE UNIQUE INDEX "counters_branch_id_name_key" ON "counters"("branch_id", "name");

-- CreateIndex
CREATE INDEX "counter_services_organization_id_branch_id_idx" ON "counter_services"("organization_id", "branch_id");
CREATE UNIQUE INDEX "counter_services_counter_id_service_id_key" ON "counter_services"("counter_id", "service_id");

-- CreateIndex
CREATE INDEX "audit_logs_organization_id_created_at_idx" ON "audit_logs"("organization_id", "created_at");
CREATE INDEX "audit_logs_branch_id_created_at_idx" ON "audit_logs"("branch_id", "created_at");

-- AddForeignKey (composite tenant-aware FKs)
ALTER TABLE "branches" ADD CONSTRAINT "branches_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "services" ADD CONSTRAINT "services_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "counters" ADD CONSTRAINT "counters_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "counters" ADD CONSTRAINT "counters_organization_id_branch_id_active_service_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "active_service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "counters" ADD CONSTRAINT "counters_assigned_operator_user_id_fkey"
  FOREIGN KEY ("assigned_operator_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "counter_services" ADD CONSTRAINT "counter_services_organization_id_branch_id_counter_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "counter_id") REFERENCES "counters"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "counter_services" ADD CONSTRAINT "counter_services_organization_id_branch_id_service_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
