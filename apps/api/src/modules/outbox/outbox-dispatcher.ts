import type { RealtimeEventEnvelope } from '@queueflow/shared-types';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import { logger } from '../../shared/logger.js';

export interface RealtimeEmitter {
  emitToRoom(room: string, eventType: string, envelope: RealtimeEventEnvelope): void;
}

export interface LockedOutboxRow {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  entity_version: number;
  rooms: string[];
  payload: Record<string, unknown>;
  attempts: number;
  created_at: Date;
}

export function createOutboxDispatcher(
  emitter: RealtimeEmitter,
  options: { batchSize?: number; maxAttempts?: number } = {},
) {
  const batchSize = options.batchSize ?? 50;
  const maxAttempts = options.maxAttempts ?? 10;
  let dispatching = false;
  let dispatchRequestedAgain = false;

  async function dispatchBatch(): Promise<number> {
    const claimed = await runInTransaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedOutboxRow[]>`
        SELECT id, event_type, aggregate_type, aggregate_id, entity_version, rooms, payload, attempts, created_at
        FROM outbox_events
        WHERE published_at IS NULL
          AND available_at <= NOW()
          AND attempts < ${maxAttempts}
        ORDER BY created_at ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `;

      if (rows.length === 0) return [];

      const publishedIds: string[] = [];
      const failedUpdates: Array<{ id: string; attempts: number; error: string }> = [];

      for (const row of rows) {
        const envelope: RealtimeEventEnvelope = {
          eventId: row.id,
          eventType: row.event_type,
          aggregateType: row.aggregate_type,
          aggregateId: row.aggregate_id,
          entityVersion: row.entity_version,
          occurredAt: new Date(row.created_at).toISOString(),
          payload: row.payload,
        };

        try {
          const rooms = Array.isArray(row.rooms) ? row.rooms : [];
          for (const room of rooms) {
            emitter.emitToRoom(room, row.event_type, envelope);
          }
          publishedIds.push(row.id);
        } catch (err) {
          failedUpdates.push({
            id: row.id,
            attempts: row.attempts + 1,
            error: err instanceof Error ? err.message : 'Unknown emit error',
          });
        }
      }

      if (publishedIds.length > 0) {
        await tx.$executeRaw`
          UPDATE outbox_events
          SET published_at = NOW(), attempts = attempts + 1
          WHERE id = ANY(${publishedIds}::uuid[])
        `;
      }

      for (const fail of failedUpdates) {
        const delaySeconds = Math.min(300, 2 ** fail.attempts);
        await tx.$executeRaw`
          UPDATE outbox_events
          SET attempts = ${fail.attempts},
              last_error = ${fail.error},
              available_at = NOW() + (${delaySeconds}::double precision * INTERVAL '1 second')
          WHERE id = ${fail.id}::uuid
        `;
      }

      return rows;
    });

    return claimed.length;
  }

  async function drainPending(): Promise<number> {
    if (dispatching) {
      dispatchRequestedAgain = true;
      return 0;
    }

    dispatching = true;
    let totalProcessed = 0;
    try {
      do {
        dispatchRequestedAgain = false;
        let processed = 0;
        do {
          processed = await dispatchBatch();
          totalProcessed += processed;
        } while (processed === batchSize);
      } while (dispatchRequestedAgain);
    } catch (err) {
      logger.warn({ err }, 'Outbox dispatch cycle failed; will retry on next tick');
    } finally {
      dispatching = false;
    }

    return totalProcessed;
  }

  return {
    dispatchBatch,
    drainPending,
    trigger() {
      void drainPending();
    },
  };
}

export type OutboxDispatcher = ReturnType<typeof createOutboxDispatcher>;
