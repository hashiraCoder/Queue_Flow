import { COUNTER_STATUS } from '@queueflow/shared-types';
import { z } from 'zod';

export const counterBranchParamSchema = z.object({
  branchId: z.string().uuid(),
});

export const counterParamSchema = z.object({
  counterId: z.string().uuid(),
});

export const createCounterSchema = z.object({
  name: z.string().trim().min(1).max(80),
  serviceIds: z.array(z.string().uuid()).min(1).max(50),
  activeServiceId: z.string().uuid().nullable().optional(),
  assignedOperatorUserId: z.string().uuid().nullable().optional(),
});

export const updateCounterSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  serviceIds: z.array(z.string().uuid()).min(1).max(50).optional(),
  assignedOperatorUserId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const updateCounterStatusSchema = z.object({
  status: z.enum([
    COUNTER_STATUS.AVAILABLE,
    COUNTER_STATUS.BUSY,
    COUNTER_STATUS.BREAK,
    COUNTER_STATUS.OFFLINE,
  ]),
  activeServiceId: z.string().uuid().nullable().optional(),
  breakRequested: z.boolean().optional(),
});
