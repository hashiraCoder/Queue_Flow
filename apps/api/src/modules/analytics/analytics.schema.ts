import { z } from 'zod';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export const analyticsFilterQuerySchema = z.object({
  organizationId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  from: z.string().regex(isoDatePattern, 'Expected YYYY-MM-DD date').optional(),
  to: z.string().regex(isoDatePattern, 'Expected YYYY-MM-DD date').optional(),
  slaWaitSeconds: z.coerce.number().int().min(30).max(14_400).default(900),
  targetUtilization: z.coerce.number().min(0.4).max(0.95).default(0.8),
});

export const counterUtilizationQuerySchema = z.object({
  organizationId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  from: z.string().regex(isoDatePattern, 'Expected YYYY-MM-DD date').optional(),
  to: z.string().regex(isoDatePattern, 'Expected YYYY-MM-DD date').optional(),
  operatingHoursPerDay: z.coerce.number().min(1).max(24).default(8),
});

export const recomputeDailyBodySchema = z.object({
  organizationId: z.string().uuid(),
  from: z.string().regex(isoDatePattern, 'Expected YYYY-MM-DD date').optional(),
  to: z.string().regex(isoDatePattern, 'Expected YYYY-MM-DD date').optional(),
  slaWaitSeconds: z.coerce.number().int().min(30).max(14_400).default(900),
});

export type AnalyticsFilterQuery = z.infer<typeof analyticsFilterQuerySchema>;
export type CounterUtilizationQuery = z.infer<typeof counterUtilizationQuerySchema>;
export type RecomputeDailyBody = z.infer<typeof recomputeDailyBodySchema>;
