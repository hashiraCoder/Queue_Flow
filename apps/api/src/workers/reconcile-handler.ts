import { TICKET_STATUS } from '@queueflow/shared-types';
import { getPrisma } from '../infrastructure/database/prisma.js';
import type { OutboxDispatcher } from '../modules/outbox/outbox-dispatcher.js';
import { logger } from '../shared/logger.js';
import { processNoShowDeadline } from './no-show-handler.js';

export async function reconcileOverdueNoShows(
  outboxDispatcher?: OutboxDispatcher,
  limit = 100,
): Promise<number> {
  const prisma = getPrisma();
  const now = new Date();

  const overdue = await prisma.ticket.findMany({
    where: {
      status: TICKET_STATUS.CALLED,
      noShowDeadlineAt: { lte: now },
    },
    select: {
      id: true,
      callGeneration: true,
    },
    orderBy: { noShowDeadlineAt: 'asc' },
    take: limit,
  });

  let transitioned = 0;
  for (const ticket of overdue) {
    const outcome = await processNoShowDeadline(
      { ticketId: ticket.id, callGeneration: ticket.callGeneration },
      outboxDispatcher,
    );
    if (outcome === 'marked_no_show') {
      transitioned += 1;
    }
  }

  // Mark booked appointments overdue by 15+ minutes past slot end as NO_SHOW
  const graceCutoff = new Date(now.getTime() - 15 * 60_000);
  await prisma.appointment.updateMany({
    where: {
      status: 'BOOKED',
      endsAt: { lte: graceCutoff },
    },
    data: {
      status: 'NO_SHOW',
      noShowAt: now,
      version: { increment: 1 },
    },
  });

  return transitioned;
}

export async function cleanupExpiredRecords(): Promise<{
  sessionsDeleted: number;
  guestSessionsDeleted: number;
  invitationsDeleted: number;
  rateLimitsDeleted: number;
  idempotencyDeleted: number;
  outboxDeleted: number;
}> {
  const prisma = getPrisma();
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600_000);

  const [sessions, guests, invitations, rateLimits, idempotency, outbox] = await Promise.all([
    prisma.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: sevenDaysAgo } }, { revokedAt: { lt: sevenDaysAgo } }],
      },
    }),
    prisma.guestSession.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: sevenDaysAgo } }, { revokedAt: { lt: sevenDaysAgo } }],
      },
    }),
    prisma.invitation.deleteMany({
      where: {
        expiresAt: { lt: sevenDaysAgo },
        acceptedAt: null,
      },
    }),
    prisma.rateLimitBucket.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    prisma.idempotencyKey.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    prisma.outboxEvent.deleteMany({
      where: {
        publishedAt: { lt: sevenDaysAgo },
      },
    }),
  ]);

  const summary = {
    sessionsDeleted: sessions.count,
    guestSessionsDeleted: guests.count,
    invitationsDeleted: invitations.count,
    rateLimitsDeleted: rateLimits.count,
    idempotencyDeleted: idempotency.count,
    outboxDeleted: outbox.count,
  };

  logger.debug(summary, 'Completed periodic expired-records cleanup');
  return summary;
}
