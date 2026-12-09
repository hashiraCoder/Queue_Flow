import { z } from 'zod';

export const counterCallNextParamSchema = z.object({
  counterId: z.string().uuid(),
});

export const ticketParamSchema = z.object({
  ticketId: z.string().uuid(),
});

export const callNextBodySchema = z.object({
  queueId: z.string().uuid().optional(),
});

export const expectedVersionSchema = z.object({
  expectedVersion: z.coerce.number().int().min(1).optional(),
});

export const abortTicketSchema = z.object({
  reason: z.string().trim().min(3).max(320),
  expectedVersion: z.coerce.number().int().min(1).optional(),
});

export const cancelTicketSchema = z.object({
  reason: z.string().trim().max(320).optional(),
  expectedVersion: z.coerce.number().int().min(1).optional(),
});

export const transferTicketSchema = z.object({
  targetQueueId: z.string().uuid(),
  targetStaffId: z.string().uuid().nullable().optional(),
  reason: z.string().trim().max(320).optional(),
  expectedVersion: z.coerce.number().int().min(1).optional(),
});

export const submitFeedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});
