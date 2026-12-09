import { VISIT_TYPES } from '@queueflow/shared-types';
import { z } from 'zod';

export const queueServiceParamSchema = z.object({
  serviceId: z.string().uuid(),
});

export const queueParamSchema = z.object({
  queueId: z.string().uuid(),
});

export const createQueueSchema = z.object({
  name: z.string().trim().min(2).max(160),
});

export const joinQueueSchema = z.object({
  notes: z.string().trim().max(200).optional(),
  customerDisplayName: z.string().trim().min(1).max(120).optional(),
  visitType: z
    .enum([
      VISIT_TYPES.WALK_IN,
      VISIT_TYPES.APPOINTMENT,
      VISIT_TYPES.STAFF_ASSISTED,
      VISIT_TYPES.KIOSK,
    ])
    .default(VISIT_TYPES.WALK_IN),
  preferredStaffId: z.string().uuid().nullable().optional(),
  intakeData: z.record(z.string(), z.unknown()).optional(),
});
