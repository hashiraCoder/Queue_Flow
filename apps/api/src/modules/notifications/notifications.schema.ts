import { z } from 'zod';

export const subscribePushSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(8).max(512),
    auth: z.string().min(4).max(256),
  }),
  ticketId: z.string().uuid().optional(),
});

export const unsubscribePushSchema = z.object({
  endpoint: z.string().url().max(2048),
});

export type SubscribePushInput = z.infer<typeof subscribePushSchema>;
export type UnsubscribePushInput = z.infer<typeof unsubscribePushSchema>;
