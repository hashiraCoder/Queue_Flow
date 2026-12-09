import { COUNTER_STATUS, SOCKET_EVENTS, TICKET_STATUS } from '@queueflow/shared-types';
import { runInTransaction } from '../infrastructure/database/prisma.js';
import type { NoShowJobPayload } from '../infrastructure/jobs/boss.js';
import type { OutboxDispatcher } from '../modules/outbox/outbox-dispatcher.js';
import { createOutboxRepository } from '../modules/outbox/outbox.repository.js';
import { createTicketsRepository } from '../modules/tickets/tickets.repository.js';
import { logger } from '../shared/logger.js';

export type NoShowOutcome =
  | 'marked_no_show'
  | 'skipped_not_found'
  | 'skipped_status_changed'
  | 'skipped_stale_generation'
  | 'skipped_not_due';

/**
 * Idempotent no-show deadline processor.
 * Verifies ticket is still CALLED, call_generation matches, and deadline has elapsed
 * under canonical lock order (counter -> queue -> ticket).
 */
export async function processNoShowDeadline(
  payload: NoShowJobPayload,
  outboxDispatcher?: OutboxDispatcher,
  nowProvider: () => Date = () => new Date(),
): Promise<NoShowOutcome> {
  const repo = createTicketsRepository();
  const outboxRepo = createOutboxRepository();

  const outcome = await runInTransaction<NoShowOutcome>(async (tx) => {
    const meta = await repo.findTicketMeta(tx, payload.ticketId);
    if (!meta) {
      return 'skipped_not_found';
    }

    const lockedCounter = meta.counterId
      ? await repo.lockCounterForUpdate(tx, meta.counterId)
      : null;
    const lockedQueue = await repo.lockQueueForUpdate(tx, meta.queueId, meta.organizationId);
    const lockedTicket = await repo.lockTicketForUpdate(tx, payload.ticketId);

    if (!lockedTicket || !lockedQueue) {
      return 'skipped_not_found';
    }

    if (lockedTicket.status !== TICKET_STATUS.CALLED) {
      return 'skipped_status_changed';
    }

    if (lockedTicket.call_generation !== payload.callGeneration) {
      return 'skipped_stale_generation';
    }

    const now = nowProvider();
    if (
      lockedTicket.no_show_deadline_at &&
      lockedTicket.no_show_deadline_at.getTime() > now.getTime()
    ) {
      return 'skipped_not_due';
    }

    const updatedTicket = await repo.updateTicket(tx, lockedTicket.id, {
      status: TICKET_STATUS.NO_SHOW,
      noShowAt: now,
      noShowDeadlineAt: null,
    });
    const updatedQueue = await repo.bumpQueueVersion(tx, lockedQueue.id);

    let releasedCounterStatus: string | null = null;
    if (lockedCounter && lockedTicket.counter_id === lockedCounter.id) {
      const nextStatus = lockedCounter.break_requested
        ? COUNTER_STATUS.BREAK
        : COUNTER_STATUS.AVAILABLE;
      const updatedCounter = await repo.updateCounterStatus(
        tx,
        lockedCounter.id,
        nextStatus,
        false,
      );
      releasedCounterStatus = updatedCounter.status;
    }

    await repo.createTicketEvent(tx, {
      organizationId: updatedTicket.organizationId,
      ticketId: updatedTicket.id,
      fromStatus: TICKET_STATUS.CALLED,
      toStatus: TICKET_STATUS.NO_SHOW,
      actorType: 'system',
      actorId: null,
      counterId: updatedTicket.counterId,
      callGeneration: updatedTicket.callGeneration,
      reason: 'No-show grace period expired',
    });

    await repo.createServiceRecord(tx, {
      organizationId: updatedTicket.organizationId,
      branchId: updatedTicket.branchId,
      serviceId: updatedTicket.serviceId,
      queueId: updatedTicket.queueId,
      counterId: updatedTicket.counterId,
      ticketId: updatedTicket.id,
      finalStatus: TICKET_STATUS.NO_SHOW,
      joinedAt: updatedTicket.joinedAt,
      calledAt: updatedTicket.calledAt,
      servingStartedAt: updatedTicket.servingStartedAt,
      endedAt: now,
      waitDurationSeconds: null,
      serviceDurationSeconds: null,
      estimatedServiceAt: updatedTicket.estimatedServiceAt,
    });

    const svc = await repo.findServiceAndBranch(tx, updatedTicket.serviceId);
    const branchSlug = svc?.branch.slug ?? '';
    const waitingCount = await repo.countWaitingInQueue(tx, updatedTicket.queueId);

    await outboxRepo.enqueue(tx, {
      organizationId: updatedTicket.organizationId,
      branchId: updatedTicket.branchId,
      queueId: updatedTicket.queueId,
      ticketId: updatedTicket.id,
      eventType: SOCKET_EVENTS.TICKET_UPDATED,
      aggregateType: 'ticket',
      aggregateId: updatedTicket.id,
      entityVersion: updatedTicket.version,
      rooms: [`ticket:${updatedTicket.id}`, `branch:${updatedTicket.branchId}`],
      payload: {
        ticketId: updatedTicket.id,
        status: updatedTicket.status,
        version: updatedTicket.version,
        peopleAhead: 0,
      },
    });

    await outboxRepo.enqueue(tx, {
      organizationId: updatedTicket.organizationId,
      branchId: updatedTicket.branchId,
      queueId: updatedTicket.queueId,
      eventType: SOCKET_EVENTS.QUEUE_UPDATED,
      aggregateType: 'queue',
      aggregateId: updatedTicket.queueId,
      entityVersion: updatedQueue.version,
      rooms: [
        `queue:${updatedTicket.queueId}`,
        `branch:${updatedTicket.branchId}`,
        `display:${branchSlug}`,
      ],
      payload: {
        queueId: updatedTicket.queueId,
        version: updatedQueue.version,
        waitingCount,
      },
    });

    if (lockedCounter && releasedCounterStatus) {
      await outboxRepo.enqueue(tx, {
        organizationId: updatedTicket.organizationId,
        branchId: updatedTicket.branchId,
        eventType: SOCKET_EVENTS.COUNTER_STATUS_CHANGED,
        aggregateType: 'counter',
        aggregateId: lockedCounter.id,
        entityVersion: lockedCounter.version + 1,
        rooms: [`branch:${updatedTicket.branchId}`],
        payload: {
          counterId: lockedCounter.id,
          status: releasedCounterStatus,
        },
      });

      await outboxRepo.enqueue(tx, {
        organizationId: updatedTicket.organizationId,
        branchId: updatedTicket.branchId,
        ticketId: updatedTicket.id,
        eventType: SOCKET_EVENTS.DISPLAY_UPDATED,
        aggregateType: 'display',
        aggregateId: updatedTicket.branchId,
        entityVersion: updatedQueue.version,
        rooms: [`display:${branchSlug}`],
        payload: {
          ticketId: updatedTicket.id,
          displayToken: updatedTicket.displayToken,
          counterName: lockedCounter.name,
          status: updatedTicket.status,
        },
      });
    }

    return 'marked_no_show';
  });

  if (outcome === 'marked_no_show') {
    outboxDispatcher?.trigger();
    logger.info(
      { ticketId: payload.ticketId, callGeneration: payload.callGeneration },
      'Marked overdue ticket as NO_SHOW',
    );
  } else {
    logger.debug({ ticketId: payload.ticketId, outcome }, 'Skipped no-show job safely');
  }

  return outcome;
}
