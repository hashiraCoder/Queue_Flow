-- QueueFlow 2.0 Phase 1: Product Foundations (Industry Configs, Org/Branch Profiles, Hours, Holidays, Rich Services, Staff Profiles, Contextual Tickets)

-- CreateEnum
CREATE TYPE "IndustryType" AS ENUM ('HEALTHCARE', 'SALON', 'EDUCATION', 'GENERAL');

-- CreateEnum
CREATE TYPE "OrganizationStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BranchOperationalStatus" AS ENUM ('OPEN', 'CLOSED', 'PAUSED', 'TEMPORARILY_UNAVAILABLE', 'FULLY_BOOKED', 'NOT_ACCEPTING_WALK_INS');

-- CreateEnum
CREATE TYPE "ServiceAvailabilityStatus" AS ENUM ('AVAILABLE', 'PAUSED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "StaffAvailabilityStatus" AS ENUM ('AVAILABLE', 'BUSY', 'ON_BREAK', 'OFF_DUTY', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "VisitType" AS ENUM ('WALK_IN', 'APPOINTMENT', 'STAFF_ASSISTED', 'KIOSK');

-- CreateEnum
CREATE TYPE "IntakeFieldType" AS ENUM ('TEXT', 'TEXTAREA', 'SELECT', 'BOOLEAN', 'NUMBER');

-- AlterTable organizations
ALTER TABLE "organizations"
  ADD COLUMN "industry" "IndustryType" NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN "status" "OrganizationStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "description" VARCHAR(1000),
  ADD COLUMN "logo_url" VARCHAR(500),
  ADD COLUMN "cover_image_url" VARCHAR(500),
  ADD COLUMN "contact_phone" VARCHAR(40),
  ADD COLUMN "contact_email" VARCHAR(320),
  ADD COLUMN "website" VARCHAR(320),
  ADD COLUMN "public_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "feature_overrides" JSONB,
  ADD COLUMN "onboarding_completed_at" TIMESTAMPTZ(6);

-- AlterTable branches
ALTER TABLE "branches"
  ADD COLUMN "contact_phone" VARCHAR(40),
  ADD COLUMN "customer_instructions" VARCHAR(1000),
  ADD COLUMN "operational_status" "BranchOperationalStatus" NOT NULL DEFAULT 'OPEN',
  ADD COLUMN "temporary_closure_reason" VARCHAR(320),
  ADD COLUMN "reopens_at" TIMESTAMPTZ(6);

-- AlterTable services (add slug nullable first, backfill deterministically, then NOT NULL + UNIQUE)
ALTER TABLE "services"
  ADD COLUMN "slug" VARCHAR(100),
  ADD COLUMN "category" VARCHAR(80),
  ADD COLUMN "price_minor" INTEGER,
  ADD COLUMN "currency" VARCHAR(8) NOT NULL DEFAULT 'INR',
  ADD COLUMN "public_visible" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "walk_in_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "appointments_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allow_staff_selection" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "availability_status" "ServiceAvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
  ADD COLUMN "required_documents" JSONB,
  ADD COLUMN "customer_instructions" VARCHAR(500),
  ADD COLUMN "operating_hours" JSONB;

UPDATE "services"
SET "slug" = LEFT(
  TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("code" || '-' || "name", '[^a-zA-Z0-9]+', '-', 'g'))),
  100
)
WHERE "slug" IS NULL;

ALTER TABLE "services"
  ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "services_branch_id_slug_key" ON "services"("branch_id", "slug");

-- CreateTable branch_operating_hours
CREATE TABLE "branch_operating_hours" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "open_time" VARCHAR(5),
    "close_time" VARCHAR(5),
    "is_closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "branch_operating_hours_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "branch_operating_hours_branch_id_day_of_week_key" ON "branch_operating_hours"("branch_id", "day_of_week");
CREATE INDEX "branch_operating_hours_organization_id_branch_id_idx" ON "branch_operating_hours"("organization_id", "branch_id");

ALTER TABLE "branch_operating_hours"
  ADD CONSTRAINT "branch_operating_hours_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable holiday_exceptions
CREATE TABLE "holiday_exceptions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "holiday_date" DATE NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "is_closed" BOOLEAN NOT NULL DEFAULT true,
    "open_time" VARCHAR(5),
    "close_time" VARCHAR(5),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holiday_exceptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "holiday_exceptions_branch_id_holiday_date_key" ON "holiday_exceptions"("branch_id", "holiday_date");
CREATE INDEX "holiday_exceptions_organization_id_branch_id_holiday_date_idx" ON "holiday_exceptions"("organization_id", "branch_id", "holiday_date");

ALTER TABLE "holiday_exceptions"
  ADD CONSTRAINT "holiday_exceptions_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable service_intake_fields
CREATE TABLE "service_intake_fields" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "key" VARCHAR(48) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "field_type" "IntakeFieldType" NOT NULL DEFAULT 'TEXT',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "options_json" JSONB,
    "placeholder" VARCHAR(160),
    "help_text" VARCHAR(240),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_intake_fields_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "service_intake_fields_service_id_key_key" ON "service_intake_fields"("service_id", "key");
CREATE INDEX "service_intake_fields_organization_id_branch_id_service_id_idx" ON "service_intake_fields"("organization_id", "branch_id", "service_id");

ALTER TABLE "service_intake_fields"
  ADD CONSTRAINT "service_intake_fields_organization_id_branch_id_service_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable staff_profiles
CREATE TABLE "staff_profiles" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "user_id" UUID,
    "display_name" VARCHAR(120) NOT NULL,
    "title" VARCHAR(120),
    "bio" VARCHAR(500),
    "photo_url" VARCHAR(500),
    "public_visible" BOOLEAN NOT NULL DEFAULT true,
    "status" "StaffAvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
    "assigned_counter_id" UUID,
    "break_requested" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staff_profiles_organization_id_id_key" ON "staff_profiles"("organization_id", "id");
CREATE UNIQUE INDEX "staff_profiles_organization_id_user_id_key" ON "staff_profiles"("organization_id", "user_id");
CREATE INDEX "staff_profiles_organization_id_branch_id_idx" ON "staff_profiles"("organization_id", "branch_id");
-- Prevent two active staff profiles from occupying the same physical counter simultaneously
CREATE UNIQUE INDEX "staff_profiles_one_active_staff_per_counter_idx"
  ON "staff_profiles"("assigned_counter_id")
  WHERE "assigned_counter_id" IS NOT NULL AND "is_active" = true;

ALTER TABLE "staff_profiles"
  ADD CONSTRAINT "staff_profiles_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "staff_profiles"
  ADD CONSTRAINT "staff_profiles_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "staff_profiles"
  ADD CONSTRAINT "staff_profiles_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "staff_profiles"
  ADD CONSTRAINT "staff_profiles_assigned_counter_id_fkey"
  FOREIGN KEY ("assigned_counter_id") REFERENCES "counters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable staff_service_assignments
CREATE TABLE "staff_service_assignments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_service_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staff_service_assignments_staff_id_service_id_key" ON "staff_service_assignments"("staff_id", "service_id");
CREATE INDEX "staff_service_assignments_organization_id_branch_id_idx" ON "staff_service_assignments"("organization_id", "branch_id");

ALTER TABLE "staff_service_assignments"
  ADD CONSTRAINT "staff_service_assignments_organization_id_staff_id_fkey"
  FOREIGN KEY ("organization_id", "staff_id") REFERENCES "staff_profiles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "staff_service_assignments"
  ADD CONSTRAINT "staff_service_assignments_organization_id_branch_id_service_fkey"
  FOREIGN KEY ("organization_id", "branch_id", "service_id") REFERENCES "services"("organization_id", "branch_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable staff_schedules
CREATE TABLE "staff_schedules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "is_working" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "staff_schedules_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staff_schedules_staff_id_day_of_week_key" ON "staff_schedules"("staff_id", "day_of_week");
CREATE INDEX "staff_schedules_organization_id_staff_id_idx" ON "staff_schedules"("organization_id", "staff_id");

ALTER TABLE "staff_schedules"
  ADD CONSTRAINT "staff_schedules_organization_id_staff_id_fkey"
  FOREIGN KEY ("organization_id", "staff_id") REFERENCES "staff_profiles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable tickets
ALTER TABLE "tickets"
  ADD COLUMN "visit_type" "VisitType" NOT NULL DEFAULT 'WALK_IN',
  ADD COLUMN "customer_display_name" VARCHAR(120),
  ADD COLUMN "intake_data" JSONB,
  ADD COLUMN "preferred_staff_id" UUID,
  ADD COLUMN "assigned_staff_id" UUID,
  ADD COLUMN "recall_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "last_recalled_at" TIMESTAMPTZ(6),
  ADD COLUMN "transferred_from_ticket_id" UUID,
  ADD COLUMN "feedback_rating" INTEGER,
  ADD COLUMN "feedback_comment" VARCHAR(500),
  ADD COLUMN "feedback_submitted_at" TIMESTAMPTZ(6);

ALTER TABLE "tickets"
  ADD CONSTRAINT "tickets_organization_id_preferred_staff_id_fkey"
  FOREIGN KEY ("organization_id", "preferred_staff_id") REFERENCES "staff_profiles"("organization_id", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "tickets"
  ADD CONSTRAINT "tickets_organization_id_assigned_staff_id_fkey"
  FOREIGN KEY ("organization_id", "assigned_staff_id") REFERENCES "staff_profiles"("organization_id", "id") ON DELETE SET NULL ON UPDATE CASCADE;
