CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

CREATE TABLE "appointments" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "service_id" UUID NOT NULL,
  "staff_id" UUID,
  "owner_user_id" UUID,
  "owner_guest_session_id" UUID,
  "owner_key" VARCHAR(80) NOT NULL,
  "booking_code" VARCHAR(16) NOT NULL,
  "customer_display_name" VARCHAR(120),
  "intake_data" JSONB,
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "ends_at" TIMESTAMPTZ(6) NOT NULL,
  "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',
  "ticket_id" UUID,
  "notes" VARCHAR(320),
  "version" INTEGER NOT NULL DEFAULT 1,
  "checked_in_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "no_show_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "appointments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointments_booking_code_key" UNIQUE ("booking_code"),
  CONSTRAINT "appointments_ticket_id_key" UNIQUE ("ticket_id"),
  CONSTRAINT "appointments_organization_id_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "appointments_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "appointments_organization_id_branch_id_fkey"
    FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "appointments_organization_id_branch_id_service_id_fkey"
    FOREIGN KEY ("organization_id", "branch_id", "service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "appointments_organization_id_staff_id_fkey"
    FOREIGN KEY ("organization_id", "staff_id") REFERENCES "staff_profiles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointments_owner_user_id_fkey"
    FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "appointments_owner_guest_session_id_fkey"
    FOREIGN KEY ("owner_guest_session_id") REFERENCES "guest_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "appointments_organization_id_ticket_id_fkey"
    FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "appointments_organization_id_branch_id_starts_at_idx" ON "appointments"("organization_id", "branch_id", "starts_at");
CREATE INDEX "appointments_staff_id_starts_at_status_idx" ON "appointments"("staff_id", "starts_at", "status");
CREATE INDEX "appointments_owner_key_starts_at_idx" ON "appointments"("owner_key", "starts_at");
