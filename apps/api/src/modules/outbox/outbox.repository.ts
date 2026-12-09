import type { Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export interface OutboxEnqueueInput {
  organizationId: string;
  branchId?: string | null;
  queueId?: string | null;
  ticketId?: string | null;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  entityVersion: number;
  rooms: string[];
  payload: Record<string, unknown>;
}

export function createOutboxRepository() {
  return {
    enqueue(db: DbClient, input: OutboxEnqueueInput) {
      return db.outboxEvent.create({
        data: {
          organizationId: input.organizationId,
          branchId: input.branchId ?? null,
          queueId: input.queueId ?? null,
          ticketId: input.ticketId ?? null,
          eventType: input.eventType,
          aggregateType: input.aggregateType,
          aggregateId: input.aggregateId,
          entityVersion: input.entityVersion,
          rooms: input.rooms as Prisma.InputJsonValue,
          payload: input.payload as Prisma.InputJsonValue,
        },
      });
    },
  };
}
