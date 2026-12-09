import { SOCKET_EVENTS, TICKET_STATUS } from '@queueflow/shared-types';
import { getPrisma, runInTransaction } from '../../infrastructure/database/prisma.js';
import { logger } from '../../shared/logger.js';
import type { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';
import { createOutboxRepository } from '../outbox/outbox.repository.js';
import {
  computeQueueEtas,
  type CounterWorkloadInput,
  type QueueEtaBatchResult,
} from './eta-engine.js';

export interface EtaScheduler {
  scheduleQueue(queueId: string): void;
  scheduleBranchService(branchId: string, serviceId: string): void;
  flushAll(): Promise<void>;
  stop(): void;
}

export function createNoopEtaScheduler(): EtaScheduler {
  return {
    scheduleQueue() {},
    scheduleBranchService() {},
    async flushAll() {},
    stop() {},
  };
}

export function createEstimationService(outboxRepo = createOutboxRepository()) {
  return {
    async recomputeQueueEtas(
      queueId: string,
      options: { nowMs?: number; outboxDispatcher?: OutboxDispatcher } = {},
    ): Promise<{ applied: boolean; reason?: string; result?: QueueEtaBatchResult }> {
      const prisma = getPrisma();
      const nowMs = options.nowMs ?? Date.now();

      const queue = await prisma.queue.findUnique({
        where: { id: queueId },
        include: {
          service: {
            include: { branch: { select: { slug: true } } },
          },
        },
      });

      if (!queue) {
        return { applied: false, reason: 'queue_not_found' };
      }

      const snapshotVersion = queue.version;

      const [waitingTickets, counters, maeRows] = await Promise.all([
        prisma.ticket.findMany({
          where: { queueId: queue.id, status: TICKET_STATUS.WAITING },
          select: { id: true, arrivalSequence: true },
          orderBy: { arrivalSequence: 'asc' },
        }),
        prisma.counter.findMany({
          where: {
            organizationId: queue.organizationId,
            branchId: queue.branchId,
            activeServiceId: queue.serviceId,
            isActive: true,
          },
          include: {
            tickets: {
              where: { status: { in: [TICKET_STATUS.CALLED, TICKET_STATUS.SERVING] } },
              select: {
                status: true,
                calledAt: true,
                servingStartedAt: true,
                noShowDeadlineAt: true,
              },
              take: 1,
            },
          },
        }),
        prisma.$queryRaw<Array<{ mae_seconds: number | null }>>`
          SELECT AVG(ABS(EXTRACT(EPOCH FROM (serving_started_at - estimated_service_at))))::double precision AS mae_seconds
          FROM (
            SELECT serving_started_at, estimated_service_at
            FROM service_records
            WHERE service_id = ${queue.serviceId}::uuid
              AND final_status = 'COMPLETED'
              AND serving_started_at IS NOT NULL
              AND estimated_service_at IS NOT NULL
            ORDER BY ended_at DESC
            LIMIT 50
          ) recent
        `,
      ]);

      if (waitingTickets.length === 0) {
        return { applied: true, reason: 'no_waiting_tickets' };
      }

      const counterInputs: CounterWorkloadInput[] = counters.map((c) => {
        const active = c.tickets[0];
        return {
          counterId: c.id,
          status: c.status,
          breakRequested: c.breakRequested,
          activeTicket: active
            ? {
                status: active.status as 'CALLED' | 'SERVING',
                calledAtMs: active.calledAt?.getTime() ?? null,
                servingStartedAtMs: active.servingStartedAt?.getTime() ?? null,
                noShowDeadlineAtMs: active.noShowDeadlineAt?.getTime() ?? null,
              }
            : null,
        };
      });

      const maeSeconds = maeRows[0]?.mae_seconds ?? null;

      const batchResult = computeQueueEtas({
        nowMs,
        queueVersion: snapshotVersion,
        expectedServiceDurationSeconds: queue.service.ewmaDurationSeconds,
        counters: counterInputs,
        waitingTickets,
        options: {
          defaultGraceSeconds: queue.service.noShowGraceSeconds,
          predictionMaeSeconds: maeSeconds,
        },
      });

      const txOutcome = await runInTransaction(async (tx) => {
        const lockedRows = await tx.$queryRaw<Array<{ version: number }>>`
          SELECT version FROM queues WHERE id = ${queue.id}::uuid FOR UPDATE
        `;
        const currentVersion = lockedRows[0]?.version;
        if (currentVersion === undefined) {
          return { applied: false as const, reason: 'queue_deleted' };
        }
        // Stale calculation version fencing: never overwrite newer queue state
        if (currentVersion !== snapshotVersion) {
          return { applied: false as const, reason: 'stale_queue_version' };
        }

        const ticketIds = batchResult.estimates.map((e) => e.ticketId);
        const etaTimestamps = batchResult.estimates.map((e) =>
          e.estimatedServiceAt ? e.estimatedServiceAt.toISOString() : null,
        );

        await tx.$executeRaw`
          UPDATE tickets AS t
          SET estimated_service_at = v.eta,
              eta_calculated_at = ${batchResult.calculatedAt},
              eta_queue_version = ${batchResult.queueVersion},
              updated_at = NOW()
          FROM UNNEST(${ticketIds}::uuid[], ${etaTimestamps}::timestamptz[]) AS v(id, eta)
          WHERE t.id = v.id
            AND t.queue_id = ${queue.id}::uuid
            AND t.status = 'WAITING'
        `;

        // Emit queue-wide ETA update plus per-ticket ETA updates
        await outboxRepo.enqueue(tx, {
          organizationId: queue.organizationId,
          branchId: queue.branchId,
          queueId: queue.id,
          eventType: SOCKET_EVENTS.ETA_UPDATED,
          aggregateType: 'queue_eta',
          aggregateId: queue.id,
          entityVersion: batchResult.queueVersion,
          rooms: [`queue:${queue.id}`, `branch:${queue.branchId}`],
          payload: {
            queueId: queue.id,
            queueVersion: batchResult.queueVersion,
            calculatedAt: batchResult.calculatedAt.toISOString(),
            eligibleCounterCount: batchResult.eligibleCounterCount,
            queuePausedNoCounters: batchResult.queuePausedNoCounters,
          },
        });

        for (const est of batchResult.estimates) {
          await outboxRepo.enqueue(tx, {
            organizationId: queue.organizationId,
            branchId: queue.branchId,
            queueId: queue.id,
            ticketId: est.ticketId,
            eventType: SOCKET_EVENTS.ETA_UPDATED,
            aggregateType: 'ticket_eta',
            aggregateId: est.ticketId,
            entityVersion: batchResult.queueVersion,
            rooms: [`ticket:${est.ticketId}`],
            payload: {
              ticketId: est.ticketId,
              queueId: queue.id,
              queueVersion: batchResult.queueVersion,
              calculatedAt: batchResult.calculatedAt.toISOString(),
              estimatedServiceAt: est.estimatedServiceAt?.toISOString() ?? null,
              estimatedWaitSeconds: est.estimatedWaitSeconds,
              rangeMinSeconds: est.rangeMinSeconds,
              rangeMaxSeconds: est.rangeMaxSeconds,
              queuePausedNoCounters: batchResult.queuePausedNoCounters,
            },
          });
        }

        return { applied: true as const };
      });

      if (!txOutcome.applied) {
        return { applied: false, reason: txOutcome.reason };
      }

      options.outboxDispatcher?.trigger();
      return { applied: true, result: batchResult };
    },

    async reconcileActiveQueues(outboxDispatcher?: OutboxDispatcher): Promise<number> {
      const prisma = getPrisma();
      const activeQueues = await prisma.queue.findMany({
        where: {
          status: { in: ['OPEN', 'PAUSED'] },
          tickets: { some: { status: TICKET_STATUS.WAITING } },
        },
        select: { id: true },
        take: 200,
      });

      let updated = 0;
      for (const q of activeQueues) {
        const res = await this.recomputeQueueEtas(q.id, { outboxDispatcher });
        if (res.applied) {
          updated += 1;
        }
      }
      return updated;
    },
  };
}

export type EstimationService = ReturnType<typeof createEstimationService>;

/**
 * Coalesces bursty queue events per queueId using trailing debounce + maxWait cap.
 */
export function createDebouncedEtaScheduler(
  estimationService: EstimationService,
  options: {
    debounceMs?: number;
    maxWaitMs?: number;
    outboxDispatcher?: OutboxDispatcher;
  } = {},
): EtaScheduler {
  const debounceMs = options.debounceMs ?? 150;
  const maxWaitMs = options.maxWaitMs ?? 1000;
  const pendingTimers = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; firstRequestedAt: number }
  >();

  async function runQueue(queueId: string) {
    pendingTimers.delete(queueId);
    try {
      await estimationService.recomputeQueueEtas(queueId, {
        outboxDispatcher: options.outboxDispatcher,
      });
    } catch (err) {
      logger.warn({ err, queueId }, 'Debounced ETA recalculation failed');
    }
  }

  return {
    scheduleQueue(queueId: string) {
      const now = Date.now();
      const existing = pendingTimers.get(queueId);
      if (existing) {
        clearTimeout(existing.timer);
        const elapsed = now - existing.firstRequestedAt;
        const delay = Math.max(0, Math.min(debounceMs, maxWaitMs - elapsed));
        existing.timer = setTimeout(() => void runQueue(queueId), delay);
        existing.timer.unref?.();
        return;
      }

      const timer = setTimeout(() => void runQueue(queueId), debounceMs);
      timer.unref?.();
      pendingTimers.set(queueId, { timer, firstRequestedAt: now });
    },

    scheduleBranchService(branchId: string, serviceId: string) {
      void getPrisma()
        .queue.findMany({
          where: { branchId, serviceId, status: { in: ['OPEN', 'PAUSED'] } },
          select: { id: true },
        })
        .then((queues) => {
          for (const q of queues) {
            this.scheduleQueue(q.id);
          }
        })
        .catch((err) => {
          logger.warn(
            { err, branchId, serviceId },
            'Failed to look up queues for counter ETA trigger',
          );
        });
    },

    async flushAll() {
      const ids = [...pendingTimers.keys()];
      for (const id of ids) {
        const entry = pendingTimers.get(id);
        if (entry) clearTimeout(entry.timer);
        await runQueue(id);
      }
    },

    stop() {
      for (const entry of pendingTimers.values()) {
        clearTimeout(entry.timer);
      }
      pendingTimers.clear();
    },
  };
}
