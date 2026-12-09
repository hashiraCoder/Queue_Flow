import type { QueueStatus, TicketStatus, VisitType } from '@queueflow/shared-types';
import type { Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export interface LockedQueueRow {
  id: string;
  organization_id: string;
  branch_id: string;
  service_id: string;
  name: string;
  status: QueueStatus;
  version: number;
  next_token_number: number;
  next_arrival_sequence: number;
}

export function createQueuesRepository() {
  return {
    findServiceWithBranch(db: DbClient, serviceId: string) {
      return db.service.findUnique({
        where: { id: serviceId },
        include: { branch: { include: { organization: true } } },
      });
    },

    findQueueWithDetails(db: DbClient, queueId: string) {
      return db.queue.findUnique({
        where: { id: queueId },
        include: {
          service: {
            include: {
              branch: {
                include: { organization: true },
              },
              intakeFields: {
                where: { isActive: true },
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              },
            },
          },
        },
      });
    },

    findPreferredStaffForService(
      db: DbClient,
      organizationId: string,
      branchId: string,
      serviceId: string,
      staffId: string,
    ) {
      return db.staffProfile.findFirst({
        where: {
          id: staffId,
          organizationId,
          isActive: true,
          OR: [{ branchId }, { branchId: null }],
          serviceAssignments: {
            some: { serviceId },
          },
        },
      });
    },

    listByBranch(db: DbClient, organizationId: string, branchId: string) {
      return db.queue.findMany({
        where: { organizationId, branchId },
        orderBy: { createdAt: 'desc' },
      });
    },

    createQueue(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        serviceId: string;
        name: string;
      },
    ) {
      return db.queue.create({
        data: {
          organizationId: data.organizationId,
          branchId: data.branchId,
          serviceId: data.serviceId,
          name: data.name,
          status: 'OPEN',
          openedAt: new Date(),
        },
      });
    },

    async lockQueueForUpdate(db: DbClient, queueId: string): Promise<LockedQueueRow | null> {
      const rows = await db.$queryRaw<LockedQueueRow[]>`
        SELECT id, organization_id, branch_id, service_id, name, status, version, next_token_number, next_arrival_sequence
        FROM queues
        WHERE id = ${queueId}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    async countActiveTicketsInQueue(db: DbClient, queueId: string): Promise<number> {
      return db.ticket.count({
        where: {
          queueId,
          status: { in: ['WAITING', 'CALLED', 'SERVING'] },
        },
      });
    },

    async countByStatus(db: DbClient, queueId: string): Promise<Record<string, number>> {
      const grouped = await db.ticket.groupBy({
        by: ['status'],
        where: { queueId },
        _count: { _all: true },
      });
      const counts: Record<string, number> = {};
      for (const row of grouped) {
        counts[row.status] = row._count._all;
      }
      return counts;
    },

    findActiveCustomerTicketInQueue(db: DbClient, queueId: string, ownerKey: string) {
      return db.ticket.findFirst({
        where: {
          queueId,
          ownerKey,
          status: { in: ['WAITING', 'CALLED', 'SERVING'] },
        },
      });
    },

    allocateSequenceAndBumpVersion(db: DbClient, queueId: string) {
      return db.queue.update({
        where: { id: queueId },
        data: {
          nextTokenNumber: { increment: 1 },
          nextArrivalSequence: { increment: 1 },
          version: { increment: 1 },
        },
      });
    },

    updateQueueStatus(
      db: DbClient,
      queueId: string,
      status: QueueStatus,
      timestamps: { openedAt?: Date; closedAt?: Date | null },
    ) {
      return db.queue.update({
        where: { id: queueId },
        data: {
          status,
          version: { increment: 1 },
          ...(timestamps.openedAt !== undefined ? { openedAt: timestamps.openedAt } : {}),
          ...(timestamps.closedAt !== undefined ? { closedAt: timestamps.closedAt } : {}),
        },
      });
    },

    createTicket(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        queueId: string;
        serviceId: string;
        tokenNumber: number;
        displayToken: string;
        arrivalSequence: number;
        visitType: VisitType;
        customerDisplayName: string | null;
        intakeData: Prisma.InputJsonValue | undefined;
        preferredStaffId: string | null;
        ownerUserId: string | null;
        ownerGuestSessionId: string | null;
        ownerKey: string;
        enforceOneActivePerCustomer: boolean;
      },
    ) {
      return db.ticket.create({
        data: {
          organizationId: data.organizationId,
          branchId: data.branchId,
          queueId: data.queueId,
          serviceId: data.serviceId,
          tokenNumber: data.tokenNumber,
          displayToken: data.displayToken,
          arrivalSequence: data.arrivalSequence,
          status: 'WAITING',
          visitType: data.visitType,
          customerDisplayName: data.customerDisplayName,
          intakeData: data.intakeData,
          preferredStaffId: data.preferredStaffId,
          ownerUserId: data.ownerUserId,
          ownerGuestSessionId: data.ownerGuestSessionId,
          ownerKey: data.ownerKey,
          enforceOneActivePerCustomer: data.enforceOneActivePerCustomer,
        },
      });
    },

    createTicketEvent(
      db: DbClient,
      data: {
        organizationId: string;
        ticketId: string;
        fromStatus: TicketStatus | null;
        toStatus: TicketStatus;
        actorType: string;
        actorId: string | null;
        callGeneration?: number;
      },
    ) {
      return db.ticketEvent.create({
        data: {
          organizationId: data.organizationId,
          ticketId: data.ticketId,
          fromStatus: data.fromStatus,
          toStatus: data.toStatus,
          actorType: data.actorType,
          actorId: data.actorId,
          callGeneration: data.callGeneration ?? 0,
        },
      });
    },

    countWaitingAhead(db: DbClient, queueId: string, arrivalSequence: number) {
      return db.ticket.count({
        where: {
          queueId,
          status: 'WAITING',
          arrivalSequence: { lt: arrivalSequence },
        },
      });
    },
  };
}
