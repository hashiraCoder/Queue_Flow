import { createRequire } from 'node:module';
import type { NotificationSubscriptionDto, VapidPublicKeyDto } from '@queueflow/shared-types';
import type webpushTypes from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof webpushTypes;
import { getEnv } from '../../config/env.js';
import { getPrisma, runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { getActorIdentity } from '../../shared/idempotency.js';
import { logger } from '../../shared/logger.js';
import { createNotificationsRepository } from './notifications.repository.js';
import type { SubscribePushInput } from './notifications.schema.js';

function mapSubscriptionDto(row: {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: Date;
}): NotificationSubscriptionDto {
  return {
    id: row.id,
    endpoint: row.endpoint,
    ticketId: row.ticketId,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createNotificationsService(repo = createNotificationsRepository()) {
  const prisma = getPrisma();

  return {
    getVapidConfig(): VapidPublicKeyDto {
      const env = getEnv();
      const enabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
      return {
        enabled,
        publicKey: enabled ? env.VAPID_PUBLIC_KEY : null,
      };
    },

    async listMySubscriptions(auth: AuthContext): Promise<NotificationSubscriptionDto[]> {
      const ownerKey = getActorIdentity(auth);
      const rows = await repo.listActiveByOwner(prisma, ownerKey);
      return rows.map(mapSubscriptionDto);
    },

    async subscribe(params: {
      auth: AuthContext;
      input: SubscribePushInput;
      userAgent?: string | null;
    }): Promise<NotificationSubscriptionDto> {
      const ownerKey = getActorIdentity(params.auth);
      const userId = params.auth.actorType === 'user' ? (params.auth.user?.id ?? null) : null;
      const guestSessionId =
        params.auth.actorType === 'guest' ? (params.auth.guest?.id ?? null) : null;

      const row = await runInTransaction(async (tx) => {
        if (params.input.ticketId) {
          const ticket = await repo.findTicketOwnership(tx, params.input.ticketId);
          if (!ticket) {
            throw AppError.notFound('Ticket not found');
          }
          const matchesUser = userId !== null && ticket.ownerUserId === userId;
          const matchesGuest =
            guestSessionId !== null && ticket.ownerGuestSessionId === guestSessionId;
          if (!matchesUser && !matchesGuest && ticket.ownerKey !== ownerKey) {
            throw AppError.notFound('Ticket not found');
          }
        }

        return repo.upsertSubscription(tx, {
          ownerKey,
          userId,
          guestSessionId,
          ticketId: params.input.ticketId ?? null,
          endpoint: params.input.endpoint,
          p256dh: params.input.keys.p256dh,
          auth: params.input.keys.auth,
          userAgent: params.userAgent ? params.userAgent.slice(0, 512) : null,
        });
      });

      return mapSubscriptionDto(row);
    },

    async unsubscribe(params: {
      auth: AuthContext;
      endpoint: string;
    }): Promise<{ removed: number }> {
      const ownerKey = getActorIdentity(params.auth);
      const result = await repo.deactivateSubscription(prisma, ownerKey, params.endpoint);
      return { removed: result.count };
    },

    /**
     * Dispatches optional Web Push notifications outside of any PostgreSQL transaction.
     * Gracefully logs SKIPPED events when VAPID keys are not configured.
     */
    async dispatchTicketCalledAlert(params: {
      ticketId: string;
      displayToken: string;
      counterName: string | null;
      branchName?: string;
      recallCount: number;
    }): Promise<void> {
      const subscriptions = await repo.findActiveForTicketDispatch(prisma, params.ticketId);
      if (subscriptions.length === 0) return;

      const env = getEnv();
      const vapidReady = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
      const eventType = params.recallCount > 0 ? 'TICKET_RECALLED' : 'TICKET_CALLED';

      if (!vapidReady) {
        for (const sub of subscriptions) {
          await repo.recordEvent(prisma, {
            subscriptionId: sub.id,
            ticketId: params.ticketId,
            eventType,
            status: 'SKIPPED',
            errorMessage: 'VAPID keys are not configured; browser in-tab alerts remain active',
          });
        }
        return;
      }

      webpush.setVapidDetails(
        env.VAPID_SUBJECT || 'mailto:ops@queueflow.local',
        env.VAPID_PUBLIC_KEY,
        env.VAPID_PRIVATE_KEY,
      );

      const payload = JSON.stringify({
        title:
          params.recallCount > 0
            ? `Final Call: Ticket ${params.displayToken}`
            : `It's your turn: Ticket ${params.displayToken}`,
        body: params.counterName
          ? `Proceed to ${params.counterName}${params.branchName ? ` at ${params.branchName}` : ''}.`
          : 'Please check your live QueueFlow ticket.',
        url: `/t/${params.ticketId}`,
      });

      for (const sub of subscriptions) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            payload,
            { TTL: 120 },
          );
          await repo.recordEvent(prisma, {
            subscriptionId: sub.id,
            ticketId: params.ticketId,
            eventType,
            status: 'SENT',
          });
        } catch (err) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode: unknown }).statusCode)
              : null;
          if (statusCode === 404 || statusCode === 410) {
            await repo.deactivateById(prisma, sub.id);
          }
          const message = err instanceof Error ? err.message.slice(0, 320) : 'Push send failed';
          logger.warn({ err, subscriptionId: sub.id }, 'Web Push notification delivery failed');
          await repo.recordEvent(prisma, {
            subscriptionId: sub.id,
            ticketId: params.ticketId,
            eventType,
            status: 'FAILED',
            errorMessage: message,
          });
        }
      }
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
