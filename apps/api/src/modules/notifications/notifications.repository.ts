import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createNotificationsRepository() {
  return {
    async findTicketOwnership(db: DbClient, ticketId: string) {
      return db.ticket.findUnique({
        where: { id: ticketId },
        select: {
          id: true,
          ownerKey: true,
          ownerUserId: true,
          ownerGuestSessionId: true,
        },
      });
    },

    async upsertSubscription(
      db: DbClient,
      data: {
        ownerKey: string;
        userId: string | null;
        guestSessionId: string | null;
        ticketId: string | null;
        endpoint: string;
        p256dh: string;
        auth: string;
        userAgent: string | null;
      },
    ) {
      return db.notificationSubscription.upsert({
        where: {
          ownerKey_endpoint: {
            ownerKey: data.ownerKey,
            endpoint: data.endpoint,
          },
        },
        update: {
          p256dh: data.p256dh,
          auth: data.auth,
          ticketId: data.ticketId,
          userId: data.userId,
          guestSessionId: data.guestSessionId,
          userAgent: data.userAgent,
          isActive: true,
        },
        create: {
          ownerKey: data.ownerKey,
          userId: data.userId,
          guestSessionId: data.guestSessionId,
          ticketId: data.ticketId,
          endpoint: data.endpoint,
          p256dh: data.p256dh,
          auth: data.auth,
          userAgent: data.userAgent,
          isActive: true,
        },
      });
    },

    async listActiveByOwner(db: DbClient, ownerKey: string) {
      return db.notificationSubscription.findMany({
        where: {
          ownerKey,
          isActive: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });
    },

    async deactivateSubscription(db: DbClient, ownerKey: string, endpoint: string) {
      return db.notificationSubscription.updateMany({
        where: {
          ownerKey,
          endpoint,
          isActive: true,
        },
        data: {
          isActive: false,
        },
      });
    },

    async deactivateById(db: DbClient, id: string) {
      return db.notificationSubscription.updateMany({
        where: { id },
        data: { isActive: false },
      });
    },

    async findActiveForTicketDispatch(db: DbClient, ticketId: string) {
      const ticket = await db.ticket.findUnique({
        where: { id: ticketId },
        select: { id: true, ownerKey: true },
      });
      if (!ticket) return [];

      return db.notificationSubscription.findMany({
        where: {
          isActive: true,
          OR: [{ ticketId: ticket.id }, { ownerKey: ticket.ownerKey }],
        },
        take: 10,
      });
    },

    async recordEvent(
      db: DbClient,
      data: {
        subscriptionId: string;
        ticketId: string | null;
        eventType: string;
        status: 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED';
        errorMessage?: string | null;
      },
    ) {
      return db.notificationEvent.create({
        data: {
          subscriptionId: data.subscriptionId,
          ticketId: data.ticketId,
          eventType: data.eventType,
          status: data.status,
          errorMessage: data.errorMessage ?? null,
        },
      });
    },
  };
}

export type NotificationsRepository = ReturnType<typeof createNotificationsRepository>;
