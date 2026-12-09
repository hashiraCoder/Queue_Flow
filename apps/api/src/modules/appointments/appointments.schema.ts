import { z } from 'zod';

export const publicSlotsParamSchema = z.object({
  slug: z.string().trim().min(1).max(80),
});

export const publicSlotsQuerySchema = z.object({
  serviceId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  staffId: z.string().uuid().optional(),
});

export const createAppointmentSchema = z.object({
  serviceId: z.string().uuid(),
  staffId: z.string().uuid().optional(),
  startsAt: z.string().datetime(),
  customerDisplayName: z.string().trim().min(1).max(120).optional(),
  notes: z.string().trim().max(320).optional(),
  intakeData: z.record(z.string(), z.union([z.string().max(400), z.boolean()])).optional(),
});

export const appointmentParamSchema = z.object({
  appointmentId: z.string().uuid(),
});

export const branchAppointmentsParamSchema = z.object({
  branchId: z.string().uuid(),
});

export const branchAppointmentsQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const appointmentActionSchema = z.object({
  expectedVersion: z.coerce.number().int().positive().optional(),
  reason: z.string().trim().max(320).optional(),
});

export const rescheduleAppointmentSchema = z.object({
  startsAt: z.string().datetime(),
  staffId: z.string().uuid().optional(),
  expectedVersion: z.coerce.number().int().positive().optional(),
});
