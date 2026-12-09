-- Phase 4: Core Queue Engine, Tickets, History, Service Records, Outbox, Idempotency & Critical Partial Indexes

-- CreateTable
CREATE TABLE "queues" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "status" "QueueStatus" NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "next_token_number" INTEGER NOT NULL DEFAULT 1,
    "next_arrival_sequence" INTEGER NOT NULL DEFAULT 1,
    "opened_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "queue_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "token_number" INTEGER NOT NULL,
    "display_token" VARCHAR(32) NOT NULL,
    "arrival_sequence" INTEGER NOT NULL,
    "status" "TicketStatus" NOT NULL DEFAULT 'WAITING',
    "counter_id" UUID,
    "owner_user_id" UUID,
    "owner_guest_session_id" UUID,
    "owner_key" VARCHAR(80) NOT NULL,
    "enforce_one_active_per_customer" BOOLEAN NOT NULL DEFAULT true,
    "call_generation" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "called_at" TIMESTAMPTZ(6),
    "serving_started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "no_show_at" TIMESTAMPTZ(6),
    "aborted_at" TIMESTAMPTZ(6),
    "no_show_deadline_at" TIMESTAMPTZ(6),
    "abort_reason" VARCHAR(320),
    "estimated_service_at" TIMESTAMPTZ(6),
    "eta_calculated_at" TIMESTAMPTZ(6),
    "eta_queue_version" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "from_status" "TicketStatus",
    "to_status" "TicketStatus" NOT NULL,
    "actor_type" VARCHAR(16) NOT NULL,
    "actor_id" UUID,
    "counter_id" UUID,
    "call_generation" INTEGER NOT NULL DEFAULT 0,
    "reason" VARCHAR(320),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_records" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "queue_id" UUID NOT NULL,
    "counter_id" UUID,
    "ticket_id" UUID NOT NULL,
    "final_status" "TicketStatus" NOT NULL,
    "joined_at" TIMESTAMPTZ(6) NOT NULL,
    "called_at" TIMESTAMPTZ(6),
    "serving_started_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6) NOT NULL,
    "wait_duration_seconds" INTEGER,
    "service_duration_seconds" INTEGER,
    "estimated_service_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "queue_id" UUID,
    "ticket_id" UUID,
    "event_type" VARCHAR(64) NOT NULL,
    "aggregate_type" VARCHAR(32) NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "entity_version" INTEGER NOT NULL,
    "rooms" JSONB NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "actor_identity" VARCHAR(128) NOT NULL,
    "endpoint" VARCHAR(160) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "queues_organization_id_id_key" ON "queues"("organization_id", "id");
CREATE UNIQUE INDEX "queues_organization_id_branch_id_id_key" ON "queues"("organization_id", "branch_id", "id");
CREATE INDEX "queues_organization_id_branch_id_service_id_idx" ON "queues"("organization_id", "branch_id", "service_id");

CREATE UNIQUE INDEX "tickets_queue_id_token_number_key" ON "tickets"("queue_id", "token_number");
CREATE UNIQUE INDEX "tickets_queue_id_arrival_sequence_key" ON "tickets"("queue_id", "arrival_sequence");
CREATE UNIQUE INDEX "tickets_organization_id_id_key" ON "tickets"("organization_id", "id");
CREATE INDEX "tickets_organization_id_branch_id_status_idx" ON "tickets"("organization_id", "branch_id", "status");
CREATE INDEX "tickets_queue_id_status_arrival_sequence_idx" ON "tickets"("queue_id", "status", "arrival_sequence");

CREATE INDEX "ticket_events_ticket_id_created_at_idx" ON "ticket_events"("ticket_id", "created_at");
CREATE INDEX "ticket_events_organization_id_created_at_idx" ON "ticket_events"("organization_id", "created_at");

CREATE UNIQUE INDEX "service_records_ticket_id_key" ON "service_records"("ticket_id");
CREATE UNIQUE INDEX "service_records_organization_id_ticket_id_key" ON "service_records"("organization_id", "ticket_id");
CREATE INDEX "service_records_organization_id_branch_id_service_id_ended_at_idx" ON "service_records"("organization_id", "branch_id", "service_id", "ended_at");

CREATE INDEX "outbox_events_organization_id_created_at_idx" ON "outbox_events"("organization_id", "created_at");

CREATE UNIQUE INDEX "idempotency_keys_actor_identity_endpoint_idempotency_key_key" ON "idempotency_keys"("actor_identity", "endpoint", "idempotency_key");
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- AddForeignKey
ALTER TABLE "queues" ADD CONSTRAINT "queues_organization_id_branch_id_service_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_branch_id_queue_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "queue_id") REFERENCES "queues"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_branch_id_service_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_branch_id_counter_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "counter_id") REFERENCES "counters"("organization_id", "branch_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tickets" ADD CONSTRAINT "tickets_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "tickets" ADD CONSTRAINT "tickets_owner_guest_session_id_fkey"
  FOREIGN KEY ("owner_guest_session_id") REFERENCES "guest_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ticket_events" ADD CONSTRAINT "ticket_events_organization_id_ticket_id_fkey"
  FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "service_records" ADD CONSTRAINT "service_records_organization_id_ticket_id_fkey"
  FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Critical QueueFlow Correctness & Performance Partial Indexes
CREATE UNIQUE INDEX IF NOT EXISTS active_counter_ticket
  ON tickets (counter_id)
  WHERE status IN ('CALLED', 'SERVING');

CREATE INDEX IF NOT EXISTS waiting_fifo
  ON tickets (queue_id, arrival_sequence)
  WHERE status = 'WAITING';

CREATE UNIQUE INDEX IF NOT EXISTS active_customer_ticket_per_queue
  ON tickets (queue_id, owner_key)
  WHERE status IN ('WAITING', 'CALLED', 'SERVING') AND enforce_one_active_per_customer = true;

CREATE INDEX IF NOT EXISTS outbox_unpublished_idx
  ON outbox_events (available_at, created_at)
  WHERE published_at IS NULL;
