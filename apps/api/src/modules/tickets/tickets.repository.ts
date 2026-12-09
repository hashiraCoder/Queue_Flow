import type { CounterStatus, QueueStatus, TicketStatus, VisitType } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export interface LockedCounterRow {
  id: string;
  organization_id: string;
  branch_id: string;
  name: string;
  status: CounterStatus;
  active_service_id: string | null;
  break_requested: boolean;
  version: number;
  is_active: boolean;
}

export interface LockedQueueForClaimRow {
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

export interface LockedTicketRow {
  id: string;
  organization_id: string;
  branch_id: string;
  queue_id: string;
  service_id: string;
  token_number: number;
  display_token: string;
  arrival_sequence: number;
  status: TicketStatus;
  visit_type: VisitType;
  customer_display_name: string | null;
  intake_data: unknown;
  counter_id: string | null;
  preferred_staff_id: string | null;
  assigned_staff_id: string | null;
  owner_user_id: string | null;
  owner_guest_session_id: string | null;
  recall_count: number;
  last_recalled_at: Date | null;
  transferred_from_ticket_id: string | null;
  call_generation: number;
  version: number;
  joined_at: Date;
  called_at: Date | null;
  serving_started_at: Date | null;
  completed_at: Date | null;
  cancelled_at: Date | null;
  no_show_at: Date | null;
  aborted_at: Date | null;
  no_show_deadline_at: Date | null;
  abort_reason: string | null;
  estimated_service_at: Date | null;
  eta_calculated_at: Date | null;
  eta_queue_version: number | null;
}

export function createTicketsRepository() {
  return {
    async lockCounterForUpdate(db: DbClient, counterId: string): Promise<LockedCounterRow | null> {
      const rows = await db.$queryRaw<LockedCounterRow[]>`
        SELECT id, organization_id, branch_id, name, status, active_service_id, break_requested, version, is_active
        FROM counters
        WHERE id = ${counterId}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    findActiveStaffAtCounter(db: DbClient, counterId: string) {
      return db.staffProfile.findFirst({
        where: {
          assignedCounterId: counterId,
          isActive: true,
        },
        select: {
          id: true,
          displayName: true,
          status: true,
          breakRequested: true,
        },
      });
    },

    async lockQueueForUpdate(
      db: DbClient,
      queueId: string,
      organizationId: string,
    ): Promise<LockedQueueForClaimRow | null> {
      const rows = await db.$queryRaw<LockedQueueForClaimRow[]>`
        SELECT id, organization_id, branch_id, service_id, name, status, version, next_token_number, next_arrival_sequence
        FROM queues
        WHERE id = ${queueId}::uuid AND organization_id = ${organizationId}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    async lockEarliestWaitingTicketForUpdate(
      db: DbClient,
      queueId: string,
      organizationId: string,
      assignedStaffId?: string | null,
    ): Promise<LockedTicketRow | null> {
      if (assignedStaffId) {
        const rows = await db.$queryRaw<LockedTicketRow[]>`
          SELECT id, organization_id, branch_id, queue_id, service_id, token_number, display_token,
                 arrival_sequence, status, visit_type, customer_display_name, intake_data,
                 counter_id, preferred_staff_id, assigned_staff_id, owner_user_id, owner_guest_session_id,
                 recall_count, last_recalled_at, transferred_from_ticket_id,
                 call_generation, version, joined_at, called_at, serving_started_at, completed_at,
                 cancelled_at, no_show_at, aborted_at, no_show_deadline_at, abort_reason,
                 estimated_service_at, eta_calculated_at, eta_queue_version
          FROM tickets
          WHERE queue_id = ${queueId}::uuid
            AND organization_id = ${organizationId}::uuid
            AND status = 'WAITING'
            AND (preferred_staff_id IS NULL OR preferred_staff_id = ${assignedStaffId}::uuid)
          ORDER BY CASE WHEN visit_type = 'APPOINTMENT' THEN 0 ELSE 1 END ASC, arrival_sequence ASC
          LIMIT 1
          FOR UPDATE
        `;
        return rows[0] ?? null;
      }

      const rows = await db.$queryRaw<LockedTicketRow[]>`
        SELECT id, organization_id, branch_id, queue_id, service_id, token_number, display_token,
               arrival_sequence, status, visit_type, customer_display_name, intake_data,
               counter_id, preferred_staff_id, assigned_staff_id, owner_user_id, owner_guest_session_id,
               recall_count, last_recalled_at, transferred_from_ticket_id,
               call_generation, version, joined_at, called_at, serving_started_at, completed_at,
               cancelled_at, no_show_at, aborted_at, no_show_deadline_at, abort_reason,
               estimated_service_at, eta_calculated_at, eta_queue_version
        FROM tickets
        WHERE queue_id = ${queueId}::uuid
          AND organization_id = ${organizationId}::uuid
          AND status = 'WAITING'
          AND preferred_staff_id IS NULL
        ORDER BY CASE WHEN visit_type = 'APPOINTMENT' THEN 0 ELSE 1 END ASC, arrival_sequence ASC
        LIMIT 1
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    async lockTicketForUpdate(db: DbClient, ticketId: string): Promise<LockedTicketRow | null> {
      const rows = await db.$queryRaw<LockedTicketRow[]>`
        SELECT id, organization_id, branch_id, queue_id, service_id, token_number, display_token,
               arrival_sequence, status, visit_type, customer_display_name, intake_data,
               counter_id, preferred_staff_id, assigned_staff_id, owner_user_id, owner_guest_session_id,
               recall_count, last_recalled_at, transferred_from_ticket_id,
               call_generation, version, joined_at, called_at, serving_started_at, completed_at,
               cancelled_at, no_show_at, aborted_at, no_show_deadline_at, abort_reason,
               estimated_service_at, eta_calculated_at, eta_queue_version
        FROM tickets
        WHERE id = ${ticketId}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    findTicketMeta(db: DbClient, ticketId: string) {
      return db.ticket.findUnique({
        where: { id: ticketId },
        select: {
          id: true,
          organizationId: true,
          branchId: true,
          queueId: true,
          serviceId: true,
          counterId: true,
          assignedStaffId: true,
        },
      });
    },

    findTicketFull(db: DbClient, ticketId: string) {
      return db.ticket.findUnique({
        where: { id: ticketId },
        include: {
          counter: { select: { name: true } },
          preferredStaff: { select: { id: true, displayName: true } },
          assignedStaff: { select: { id: true, displayName: true } },
          queue: { select: { version: true } },
          service: {
            select: {
              name: true,
              branch: {
                select: {
                  name: true,
                  address: true,
                  organization: { select: { name: true } },
                },
              },
            },
          },
        },
      });
    },

    findTicketEvents(db: DbClient, ticketId: string) {
      return db.ticketEvent.findMany({
        where: { ticketId },
        orderBy: { createdAt: 'asc' },
      });
    },

    findOpenQueueForService(
      db: DbClient,
      organizationId: string,
      branchId: string,
      serviceId: string,
    ) {
      return db.queue.findFirst({
        where: {
          organizationId,
          branchId,
          serviceId,
          status: 'OPEN',
        },
        orderBy: { createdAt: 'asc' },
      });
    },

    findServiceAndBranch(db: DbClient, serviceId: string) {
      return db.service.findUnique({
        where: { id: serviceId },
        include: {
          branch: {
            select: {
              id: true,
              name: true,
              slug: true,
              address: true,
              organization: { select: { name: true } },
            },
          },
        },
      });
    },

    findActiveTicketAtCounter(db: DbClient, counterId: string) {
      return db.ticket.findFirst({
        where: {
          counterId,
          status: { in: ['CALLED', 'SERVING'] },
        },
        select: { id: true },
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

    countWaitingInQueue(db: DbClient, queueId: string) {
      return db.ticket.count({
        where: { queueId, status: 'WAITING' },
      });
    },

    markTicketCalled(
      db: DbClient,
      ticketId: string,
      counterId: string,
      assignedStaffId: string | null,
      calledAt: Date,
      noShowDeadlineAt: Date,
    ) {
      return db.ticket.update({
        where: { id: ticketId },
        data: {
          status: 'CALLED',
          counterId,
          assignedStaffId,
          calledAt,
          noShowDeadlineAt,
          callGeneration: { increment: 1 },
          version: { increment: 1 },
        },
      });
    },

    markTicketRecalled(db: DbClient, ticketId: string, recalledAt: Date, noShowDeadlineAt: Date) {
      return db.ticket.update({
        where: { id: ticketId },
        data: {
          recallCount: { increment: 1 },
          lastRecalledAt: recalledAt,
          noShowDeadlineAt,
          callGeneration: { increment: 1 },
          version: { increment: 1 },
        },
      });
    },

    updateTicket(
      db: DbClient,
      ticketId: string,
      data: {
        status: TicketStatus;
        branchId?: string;
        queueId?: string;
        serviceId?: string;
        tokenNumber?: number;
        displayToken?: string;
        counterId?: string | null;
        preferredStaffId?: string | null;
        assignedStaffId?: string | null;
        arrivalSequence?: number;
        servingStartedAt?: Date | null;
        completedAt?: Date | null;
        cancelledAt?: Date | null;
        noShowAt?: Date | null;
        abortedAt?: Date | null;
        noShowDeadlineAt?: Date | null;
        abortReason?: string | null;
      },
    ) {
      return db.ticket.update({
        where: { id: ticketId },
        data: {
          ...data,
          version: { increment: 1 },
        },
      });
    },

    updateCounterStatus(
      db: DbClient,
      counterId: string,
      status: CounterStatus,
      breakRequested?: boolean,
    ) {
      return db.counter.update({
        where: { id: counterId },
        data: {
          status,
          ...(breakRequested !== undefined ? { breakRequested } : {}),
          version: { increment: 1 },
        },
      });
    },

    bumpQueueVersion(db: DbClient, queueId: string, incrementArrivalSequence = false) {
      return db.queue.update({
        where: { id: queueId },
        data: {
          version: { increment: 1 },
          ...(incrementArrivalSequence
            ? { nextTokenNumber: { increment: 1 }, nextArrivalSequence: { increment: 1 } }
            : {}),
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
        counterId?: string | null;
        callGeneration: number;
        reason?: string | null;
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
          counterId: data.counterId ?? null,
          callGeneration: data.callGeneration,
          reason: data.reason ?? null,
        },
      });
    },

    createServiceRecord(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        serviceId: string;
        queueId: string;
        counterId: string | null;
        ticketId: string;
        finalStatus: TicketStatus;
        joinedAt: Date;
        calledAt: Date | null;
        servingStartedAt: Date | null;
        endedAt: Date;
        waitDurationSeconds: number | null;
        serviceDurationSeconds: number | null;
        estimatedServiceAt: Date | null;
      },
    ) {
      return db.serviceRecord.create({ data });
    },
  };
}
