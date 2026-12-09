import { STAFF_AVAILABILITY_STATUS } from '@queueflow/shared-types';
import { z } from 'zod';

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const staffBranchParamSchema = z.object({
  branchId: z.string().uuid(),
});

export const staffParamSchema = z.object({
  staffId: z.string().uuid(),
});

export const createStaffSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  title: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  photoUrl: z.string().trim().url().max(500).optional(),
  publicVisible: z.boolean().default(true),
  userId: z.string().uuid().nullable().optional(),
  serviceIds: z.array(z.string().uuid()).max(50).default([]),
});

export const updateStaffSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().max(120).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  photoUrl: z.string().trim().url().max(500).nullable().optional(),
  publicVisible: z.boolean().optional(),
  branchId: z.string().uuid().nullable().optional(),
  userId: z.string().uuid().nullable().optional(),
  serviceIds: z.array(z.string().uuid()).max(50).optional(),
  isActive: z.boolean().optional(),
});

export const upsertStaffSchedulesSchema = z.object({
  schedules: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: z.string().regex(hhmmRegex, 'Use HH:MM format'),
        endTime: z.string().regex(hhmmRegex, 'Use HH:MM format'),
        isWorking: z.boolean(),
      }),
    )
    .min(1)
    .max(7),
});

export const updateStaffAvailabilitySchema = z.object({
  status: z.enum([
    STAFF_AVAILABILITY_STATUS.AVAILABLE,
    STAFF_AVAILABILITY_STATUS.BUSY,
    STAFF_AVAILABILITY_STATUS.ON_BREAK,
    STAFF_AVAILABILITY_STATUS.OFF_DUTY,
    STAFF_AVAILABILITY_STATUS.UNAVAILABLE,
  ]),
  breakRequested: z.boolean().optional(),
});

export const assignStaffCounterSchema = z.object({
  counterId: z.string().uuid().nullable(),
});
