import { BRANCH_OPERATIONAL_STATUS } from '@queueflow/shared-types';
import { z } from 'zod';

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const orgBranchParamSchema = z.object({
  organizationId: z.string().uuid(),
});

export const branchParamSchema = z.object({
  branchId: z.string().uuid(),
});

export const holidayParamSchema = z.object({
  branchId: z.string().uuid(),
  holidayId: z.string().uuid(),
});

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'),
  timezone: z.string().trim().min(1).max(64).default('UTC'),
  address: z.string().trim().max(320).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  customerInstructions: z.string().trim().max(1000).optional(),
  operationalStatus: z
    .enum([
      BRANCH_OPERATIONAL_STATUS.OPEN,
      BRANCH_OPERATIONAL_STATUS.CLOSED,
      BRANCH_OPERATIONAL_STATUS.PAUSED,
      BRANCH_OPERATIONAL_STATUS.TEMPORARILY_UNAVAILABLE,
      BRANCH_OPERATIONAL_STATUS.FULLY_BOOKED,
      BRANCH_OPERATIONAL_STATUS.NOT_ACCEPTING_WALK_INS,
    ])
    .default(BRANCH_OPERATIONAL_STATUS.OPEN),
  operatingHours: z.record(z.string(), z.unknown()).optional(),
});

export const updateBranchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  address: z.string().trim().max(320).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  customerInstructions: z.string().trim().max(1000).nullable().optional(),
  operationalStatus: z
    .enum([
      BRANCH_OPERATIONAL_STATUS.OPEN,
      BRANCH_OPERATIONAL_STATUS.CLOSED,
      BRANCH_OPERATIONAL_STATUS.PAUSED,
      BRANCH_OPERATIONAL_STATUS.TEMPORARILY_UNAVAILABLE,
      BRANCH_OPERATIONAL_STATUS.FULLY_BOOKED,
      BRANCH_OPERATIONAL_STATUS.NOT_ACCEPTING_WALK_INS,
    ])
    .optional(),
  temporaryClosureReason: z.string().trim().max(320).nullable().optional(),
  reopensAt: z.string().datetime().nullable().optional(),
  operatingHours: z.record(z.string(), z.unknown()).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const upsertWeeklyHoursSchema = z.object({
  days: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        openTime: z.string().regex(hhmmRegex, 'Use HH:MM 24h format').nullable(),
        closeTime: z.string().regex(hhmmRegex, 'Use HH:MM 24h format').nullable(),
        isClosed: z.boolean(),
      }),
    )
    .min(1)
    .max(7),
});

export const createHolidaySchema = z.object({
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  name: z.string().trim().min(2).max(160),
  isClosed: z.boolean().default(true),
  openTime: z.string().regex(hhmmRegex, 'Use HH:MM 24h format').nullable().optional(),
  closeTime: z.string().regex(hhmmRegex, 'Use HH:MM 24h format').nullable().optional(),
});
