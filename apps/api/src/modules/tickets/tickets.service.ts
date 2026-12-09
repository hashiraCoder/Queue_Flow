import {
  COUNTER_STATUS,
  ERROR_CODES,
  QUEUE_STATUS,
  ROLES,
  SOCKET_EVENTS,
  STAFF_AVAILABILITY_STATUS,
  TICKET_STATUS,
  type CounterWorkspaceDto,
  type TicketDto,
  type TicketEventDto,
  type TicketStatus,
  type VisitType,
} from '@queueflow/shared-types';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { JobScheduler } from '../../infrastructure/jobs/boss.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { executeIdempotentTransaction, getActorIdentity } from '../../shared/idempotency.js';
import { assertBranchResourceAccess } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import { updateEwmaDuration } from '../estimation/eta-engine.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import { createNotificationsService } from '../notifications/notifications.service.js';
import { createOutboxRepository } from '../outbox/outbox.repository.js';
import { assertValidTicketTransition } from './ticket-state-machine.js';
import { createTicketsRepository } from './tickets.repository.js';

function mapTicketDto(params: {
  ticket: {
    id: string;
    organizationId: string;
    branchId: string;
    queueId: string;
    serviceId: string;
    tokenNumber: number;
    displayToken: string;
    arrivalSequence: number;
    status: TicketStatus;
    visitType?: VisitType;
    customerDisplayName?: string | null;
    intakeData?: unknown;
    counterId: string | null;
    preferredStaffId?: string | null;
    assignedStaffId?: string | null;
    recallCount?: number;
    lastRecalledAt?: Date | null;
    transferredFromTicketId?: string | null;
    feedbackRating?: number | null;
    feedbackComment?: string | null;
    feedbackSubmittedAt?: Date | null;
    callGeneration: number;
    version: number;
    joinedAt: Date;
    calledAt: Date | null;
    servingStartedAt: Date | null;
    completedAt: Date | null;
    cancelledAt: Date | null;
    noShowAt: Date | null;
    abortedAt: Date | null;
    noShowDeadlineAt: Date | null;
    abortReason: string | null;
    estimatedServiceAt: Date | null;
    etaCalculatedAt: Date | null;
  };
  counterName: string | null;
  preferredStaffName?: string | null;
  assignedStaffName?: string | null;
  organizationName?: string;
  branchName?: string;
  branchAddress?: string | null;
  serviceName?: string;
  peopleAhead: number;
  queueVersion: number;
}): TicketDto {
  const t = params.ticket;
  const estimatedWaitSeconds =
    t.estimatedServiceAt !== null
      ? Math.max(0, Math.round((t.estimatedServiceAt.getTime() - Date.now()) / 1000))
      : null;

  return {
    id: t.id,
    organizationId: t.organizationId,
    branchId: t.branchId,
    queueId: t.queueId,
    serviceId: t.serviceId,
    tokenNumber: t.tokenNumber,
    displayToken: t.displayToken,
    arrivalSequence: t.arrivalSequence,
    status: t.status,
    visitType: t.visitType ?? 'WALK_IN',
    customerDisplayName: t.customerDisplayName ?? null,
    intakeData: (t.intakeData as Record<string, unknown> | null) ?? null,
    counterId: t.counterId,
    counterName: params.counterName,
    preferredStaffId: t.preferredStaffId ?? null,
    preferredStaffName: params.preferredStaffName ?? null,
    assignedStaffId: t.assignedStaffId ?? null,
    assignedStaffName: params.assignedStaffName ?? null,
    organizationName: params.organizationName,
    branchName: params.branchName,
    branchAddress: params.branchAddress,
    serviceName: params.serviceName,
    recallCount: t.recallCount ?? 0,
    lastRecalledAt: t.lastRecalledAt?.toISOString() ?? null,
    transferredFromTicketId: t.transferredFromTicketId ?? null,
    feedbackRating: t.feedbackRating ?? null,
    feedbackComment: t.feedbackComment ?? null,
    feedbackSubmittedAt: t.feedbackSubmittedAt?.toISOString() ?? null,
    callGeneration: t.callGeneration,
    version: t.version,
    peopleAhead: params.peopleAhead,
    joinedAt: t.joinedAt.toISOString(),
    calledAt: t.calledAt?.toISOString() ?? null,
    servingStartedAt: t.servingStartedAt?.toISOString() ?? null,
    completedAt: t.completedAt?.toISOString() ?? null,
    cancelledAt: t.cancelledAt?.toISOString() ?? null,
    noShowAt: t.noShowAt?.toISOString() ?? null,
    abortedAt: t.abortedAt?.toISOString() ?? null,
    noShowDeadlineAt: t.noShowDeadlineAt?.toISOString() ?? null,
    abortReason: t.abortReason,
    estimatedWaitSeconds,
    estimatedServiceAt: t.estimatedServiceAt?.toISOString() ?? null,
    etaCalculatedAt: t.etaCalculatedAt?.toISOString() ?? null,
    queueVersion: params.queueVersion,
  };
}

function isTicketOwner(
  auth: AuthContext,
  ticket: { ownerUserId: string | null; ownerGuestSessionId: string | null },
): boolean {
  if (auth.actorType === 'user' && auth.user && ticket.ownerUserId === auth.user.id) {
    return true;
  }
  if (auth.actorType === 'guest' && auth.guest && ticket.ownerGuestSessionId === auth.guest.id) {
    return true;
  }
  return false;
}

function isBranchStaff(auth: AuthContext, organizationId: string, branchId: string): boolean {
  if (auth.actorType !== 'user' || !auth.user) return false;
  if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) return true;
  return auth.user.memberships.some(
    (m) =>
      m.organizationId === organizationId &&
      [ROLES.ORGANIZATION_OWNER, ROLES.BRANCH_MANAGER, ROLES.COUNTER_OPERATOR].includes(
        m.role as
          | typeof ROLES.ORGANIZATION_OWNER
          | typeof ROLES.BRANCH_MANAGER
          | typeof ROLES.COUNTER_OPERATOR,
      ) &&
      (m.branchId === null || m.branchId === branchId),
  );
}

export interface TicketsServiceHooks {
  onOutboxCommitted?: () => void;
  getJobScheduler?: () => JobScheduler | undefined;
  getEtaScheduler?: () => EtaScheduler | undefined;
}

export function createTicketsService(
  repo = createTicketsRepository(),
  outboxRepo = createOutboxRepository(),
  auditRepo = createAuditRepository(),
  hooks: TicketsServiceHooks = {},
) {
  const notificationsService = createNotificationsService();
  return {
    async callNext(params: {
      auth: AuthContext;
      counterId: string;
      queueId?: string;
      idempotencyKey?: string;
      requestId?: string;
    }) {
      const actorIdentity = getActorIdentity(params.auth);

      const result = await executeIdempotentTransaction<{
        ticket: TicketDto | null;
        queueEmpty: boolean;
      }>({
        actorIdentity,
        endpoint: `POST /api/v1/counters/${params.counterId}/call-next`,
        idempotencyKey: params.idempotencyKey,
        payload: { counterId: params.counterId, queueId: params.queueId ?? null },
        run: async (tx) => {
          // Canonical lock order: counter -> queue -> ticket
          const counter = await repo.lockCounterForUpdate(tx, params.counterId);
          if (!counter || !counter.is_active) {
            throw AppError.notFound('Counter not found');
          }

          assertBranchResourceAccess(params.auth, counter.organization_id, counter.branch_id, [
            ROLES.ORGANIZATION_OWNER,
            ROLES.BRANCH_MANAGER,
            ROLES.COUNTER_OPERATOR,
          ]);

          if (counter.status !== COUNTER_STATUS.AVAILABLE) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_COUNTER_UNAVAILABLE,
              `Counter is ${counter.status} and cannot call next ticket`,
            );
          }

          if (!counter.active_service_id) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_COUNTER_UNAVAILABLE,
              'Counter does not have an active service selected',
            );
          }

          const existingCounterTicket = await repo.findActiveTicketAtCounter(tx, counter.id);
          if (existingCounterTicket) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_COUNTER_UNAVAILABLE,
              'Counter already has an active assigned ticket',
            );
          }

          let targetQueueId = params.queueId;
          if (!targetQueueId) {
            const openQueue = await repo.findOpenQueueForService(
              tx,
              counter.organization_id,
              counter.branch_id,
              counter.active_service_id,
            );
            if (!openQueue) {
              return { statusCode: 200, body: { ticket: null, queueEmpty: true } };
            }
            targetQueueId = openQueue.id;
          }

          const queue = await repo.lockQueueForUpdate(tx, targetQueueId, counter.organization_id);
          if (!queue || queue.branch_id !== counter.branch_id) {
            throw AppError.notFound('Queue not found in counter branch');
          }
          if (queue.service_id !== counter.active_service_id) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              'Queue service does not match counter active service',
            );
          }
          if (queue.status !== QUEUE_STATUS.OPEN) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_CLOSED,
              `Queue is ${queue.status} and cannot dispense tickets`,
            );
          }

          const activeStaff = await repo.findActiveStaffAtCounter(tx, counter.id);

          const waitingTicket = await repo.lockEarliestWaitingTicketForUpdate(
            tx,
            queue.id,
            counter.organization_id,
            activeStaff?.id ?? null,
          );
          if (!waitingTicket) {
            return { statusCode: 200, body: { ticket: null, queueEmpty: true } };
          }

          const svc = await repo.findServiceAndBranch(tx, queue.service_id);
          const now = new Date();
          const noShowDeadlineAt = new Date(
            now.getTime() + (svc?.noShowGraceSeconds ?? 180) * 1000,
          );

          const updatedTicket = await repo.markTicketCalled(
            tx,
            waitingTicket.id,
            counter.id,
            activeStaff?.id ?? null,
            now,
            noShowDeadlineAt,
          );
          if (activeStaff) {
            await tx.staffProfile.update({
              where: { id: activeStaff.id },
              data: { status: STAFF_AVAILABILITY_STATUS.BUSY, version: { increment: 1 } },
            });
          }
          const updatedCounter = await repo.updateCounterStatus(
            tx,
            counter.id,
            COUNTER_STATUS.BUSY,
          );
          const updatedQueue = await repo.bumpQueueVersion(tx, queue.id);

          await repo.createTicketEvent(tx, {
            organizationId: updatedTicket.organizationId,
            ticketId: updatedTicket.id,
            fromStatus: TICKET_STATUS.WAITING,
            toStatus: TICKET_STATUS.CALLED,
            actorType: params.auth.actorType,
            actorId: params.auth.user?.id ?? null,
            counterId: counter.id,
            callGeneration: updatedTicket.callGeneration,
          });

          const waitingCount = await repo.countWaitingInQueue(tx, queue.id);
          const branchSlug = svc?.branch.slug ?? '';

          await outboxRepo.enqueue(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: updatedTicket.branchId,
            queueId: updatedTicket.queueId,
            ticketId: updatedTicket.id,
            eventType: SOCKET_EVENTS.TICKET_CALLED,
            aggregateType: 'ticket',
            aggregateId: updatedTicket.id,
            entityVersion: updatedTicket.version,
            rooms: [`ticket:${updatedTicket.id}`, `branch:${updatedTicket.branchId}`],
            payload: {
              ticketId: updatedTicket.id,
              displayToken: updatedTicket.displayToken,
              counterId: counter.id,
              counterName: counter.name,
              callGeneration: updatedTicket.callGeneration,
              noShowDeadlineAt: noShowDeadlineAt.toISOString(),
              version: updatedTicket.version,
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
              counterName: counter.name,
              status: updatedTicket.status,
            },
          });

          await outboxRepo.enqueue(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: updatedTicket.branchId,
            eventType: SOCKET_EVENTS.COUNTER_STATUS_CHANGED,
            aggregateType: 'counter',
            aggregateId: counter.id,
            entityVersion: updatedCounter.version,
            rooms: [`branch:${updatedTicket.branchId}`],
            payload: {
              counterId: counter.id,
              status: updatedCounter.status,
              version: updatedCounter.version,
            },
          });

          return {
            statusCode: 200,
            body: {
              queueEmpty: false,
              ticket: mapTicketDto({
                ticket: updatedTicket,
                counterName: counter.name,
                assignedStaffName: activeStaff?.displayName ?? null,
                organizationName: svc?.branch.organization.name,
                branchName: svc?.branch.name,
                branchAddress: svc?.branch.address,
                serviceName: svc?.name,
                peopleAhead: 0,
                queueVersion: updatedQueue.version,
              }),
            },
          };
        },
      });

      if (!result.replayed && result.body.ticket && result.body.ticket.noShowDeadlineAt) {
        await hooks.getJobScheduler?.()?.scheduleNoShow(
          {
            ticketId: result.body.ticket.id,
            callGeneration: result.body.ticket.callGeneration,
          },
          new Date(result.body.ticket.noShowDeadlineAt),
        );
      }
      if (!result.replayed && result.body.ticket) {
        hooks.onOutboxCommitted?.();
        hooks.getEtaScheduler?.()?.scheduleQueue(result.body.ticket.queueId);
        void notificationsService
          .dispatchTicketCalledAlert({
            ticketId: result.body.ticket.id,
            displayToken: result.body.ticket.displayToken,
            counterName: result.body.ticket.counterName,
            branchName: result.body.ticket.branchName,
            recallCount: result.body.ticket.recallCount,
          })
          .catch(() => undefined);
      }
      return result;
    },

    async listMyTickets(auth: AuthContext): Promise<TicketDto[]> {
      return runInTransaction(async (tx) => {
        const whereOwner =
          auth.actorType === 'user' && auth.user
            ? { ownerUserId: auth.user.id }
            : auth.actorType === 'guest' && auth.guest
              ? { ownerGuestSessionId: auth.guest.id }
              : null;

        if (!whereOwner) return [];

        const tickets = await tx.ticket.findMany({
          where: whereOwner,
          include: {
            counter: { select: { name: true } },
            preferredStaff: { select: { displayName: true } },
            assignedStaff: { select: { displayName: true } },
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
          orderBy: { joinedAt: 'desc' },
          take: 20,
        });

        const results: TicketDto[] = [];
        for (const t of tickets) {
          const peopleAhead =
            t.status === TICKET_STATUS.WAITING
              ? await repo.countWaitingAhead(tx, t.queueId, t.arrivalSequence)
              : 0;
          results.push(
            mapTicketDto({
              ticket: t,
              counterName: t.counter?.name ?? null,
              preferredStaffName: t.preferredStaff?.displayName ?? null,
              assignedStaffName: t.assignedStaff?.displayName ?? null,
              organizationName: t.service.branch.organization.name,
              branchName: t.service.branch.name,
              branchAddress: t.service.branch.address,
              serviceName: t.service.name,
              peopleAhead,
              queueVersion: t.queue.version,
            }),
          );
        }
        return results;
      });
    },

    async getCounterWorkspace(auth: AuthContext, counterId: string): Promise<CounterWorkspaceDto> {
      return runInTransaction(async (tx) => {
        const counter = await tx.counter.findUnique({
          where: { id: counterId },
          include: { counterServices: { select: { serviceId: true } } },
        });
        if (!counter) {
          throw AppError.notFound('Counter not found');
        }

        assertBranchResourceAccess(auth, counter.organizationId, counter.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);

        const activeTicketRow = await tx.ticket.findFirst({
          where: { counterId: counter.id, status: { in: ['CALLED', 'SERVING'] } },
          include: {
            preferredStaff: { select: { displayName: true } },
            assignedStaff: { select: { displayName: true } },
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

        const assignedStaffRow = await tx.staffProfile.findFirst({
          where: { assignedCounterId: counter.id, isActive: true },
          include: {
            serviceAssignments: { select: { serviceId: true } },
          },
        });

        const activeQueueRow = counter.activeServiceId
          ? await tx.queue.findFirst({
              where: {
                organizationId: counter.organizationId,
                branchId: counter.branchId,
                serviceId: counter.activeServiceId,
                status: { in: ['OPEN', 'PAUSED'] },
              },
              orderBy: { createdAt: 'desc' },
            })
          : null;

        let queueCounts: Record<string, number> = {};
        let waitingPreview: CounterWorkspaceDto['waitingPreview'] = [];
        if (activeQueueRow) {
          const grouped = await tx.ticket.groupBy({
            by: ['status'],
            where: { queueId: activeQueueRow.id },
            _count: { _all: true },
          });
          queueCounts = Object.fromEntries(grouped.map((g) => [g.status, g._count._all]));

          const nextRows = await tx.ticket.findMany({
            where: { queueId: activeQueueRow.id, status: 'WAITING' },
            select: {
              id: true,
              displayToken: true,
              arrivalSequence: true,
              visitType: true,
              customerDisplayName: true,
              preferredStaffId: true,
              preferredStaff: { select: { displayName: true } },
              joinedAt: true,
              estimatedServiceAt: true,
            },
            orderBy: { arrivalSequence: 'asc' },
            take: 5,
          });
          waitingPreview = nextRows.map((w) => ({
            id: w.id,
            displayToken: w.displayToken,
            arrivalSequence: w.arrivalSequence,
            visitType: w.visitType,
            customerDisplayName: w.customerDisplayName,
            preferredStaffId: w.preferredStaffId,
            preferredStaffName: w.preferredStaff?.displayName ?? null,
            joinedAt: w.joinedAt.toISOString(),
            estimatedServiceAt: w.estimatedServiceAt?.toISOString() ?? null,
          }));
        }

        const recentEventsRows = await tx.ticketEvent.findMany({
          where: { counterId: counter.id, organizationId: counter.organizationId },
          orderBy: { createdAt: 'desc' },
          take: 10,
        });

        return {
          counter: {
            id: counter.id,
            organizationId: counter.organizationId,
            branchId: counter.branchId,
            name: counter.name,
            status: counter.status,
            activeServiceId: counter.activeServiceId,
            assignedOperatorUserId: counter.assignedOperatorUserId,
            breakRequested: counter.breakRequested,
            version: counter.version,
            isActive: counter.isActive,
            serviceIds: counter.counterServices.map((cs) => cs.serviceId),
            createdAt: counter.createdAt.toISOString(),
            updatedAt: counter.updatedAt.toISOString(),
          },
          assignedStaff: assignedStaffRow
            ? {
                id: assignedStaffRow.id,
                organizationId: assignedStaffRow.organizationId,
                branchId: assignedStaffRow.branchId,
                userId: assignedStaffRow.userId,
                displayName: assignedStaffRow.displayName,
                title: assignedStaffRow.title,
                bio: assignedStaffRow.bio,
                photoUrl: assignedStaffRow.photoUrl,
                publicVisible: assignedStaffRow.publicVisible,
                status: assignedStaffRow.status,
                assignedCounterId: assignedStaffRow.assignedCounterId,
                assignedCounterName: counter.name,
                breakRequested: assignedStaffRow.breakRequested,
                version: assignedStaffRow.version,
                isActive: assignedStaffRow.isActive,
                serviceIds: assignedStaffRow.serviceAssignments.map((a) => a.serviceId),
                createdAt: assignedStaffRow.createdAt.toISOString(),
                updatedAt: assignedStaffRow.updatedAt.toISOString(),
              }
            : null,
          activeTicket: activeTicketRow
            ? mapTicketDto({
                ticket: activeTicketRow,
                counterName: counter.name,
                preferredStaffName: activeTicketRow.preferredStaff?.displayName ?? null,
                assignedStaffName: activeTicketRow.assignedStaff?.displayName ?? null,
                organizationName: activeTicketRow.service.branch.organization.name,
                branchName: activeTicketRow.service.branch.name,
                branchAddress: activeTicketRow.service.branch.address,
                serviceName: activeTicketRow.service.name,
                peopleAhead: 0,
                queueVersion: activeTicketRow.queue.version,
              })
            : null,
          activeQueue: activeQueueRow
            ? {
                id: activeQueueRow.id,
                organizationId: activeQueueRow.organizationId,
                branchId: activeQueueRow.branchId,
                serviceId: activeQueueRow.serviceId,
                name: activeQueueRow.name,
                status: activeQueueRow.status,
                version: activeQueueRow.version,
                waitingCount: queueCounts.WAITING ?? 0,
                calledCount: queueCounts.CALLED ?? 0,
                servingCount: queueCounts.SERVING ?? 0,
                openedAt: activeQueueRow.openedAt?.toISOString() ?? null,
                closedAt: activeQueueRow.closedAt?.toISOString() ?? null,
                createdAt: activeQueueRow.createdAt.toISOString(),
                updatedAt: activeQueueRow.updatedAt.toISOString(),
              }
            : null,
          waitingPreview,
          recentEvents: recentEventsRows.map((ev) => ({
            id: ev.id,
            ticketId: ev.ticketId,
            fromStatus: ev.fromStatus,
            toStatus: ev.toStatus,
            actorType: ev.actorType,
            counterId: ev.counterId,
            callGeneration: ev.callGeneration,
            reason: ev.reason,
            createdAt: ev.createdAt.toISOString(),
          })),
        };
      });
    },

    async getTicketSnapshot(auth: AuthContext, ticketId: string): Promise<TicketDto> {
      return runInTransaction(async (tx) => {
        const ticket = await repo.findTicketFull(tx, ticketId);
        if (!ticket) {
          throw AppError.notFound('Ticket not found');
        }

        if (
          !isTicketOwner(auth, ticket) &&
          !isBranchStaff(auth, ticket.organizationId, ticket.branchId)
        ) {
          throw AppError.notFound('Ticket not found');
        }

        const peopleAhead =
          ticket.status === TICKET_STATUS.WAITING
            ? await repo.countWaitingAhead(tx, ticket.queueId, ticket.arrivalSequence)
            : 0;

        return mapTicketDto({
          ticket,
          counterName: ticket.counter?.name ?? null,
          preferredStaffName: ticket.preferredStaff?.displayName ?? null,
          assignedStaffName: ticket.assignedStaff?.displayName ?? null,
          organizationName: ticket.service.branch.organization.name,
          branchName: ticket.service.branch.name,
          branchAddress: ticket.service.branch.address,
          serviceName: ticket.service.name,
          peopleAhead,
          queueVersion: ticket.queue.version,
        });
      });
    },

    async getTicketEvents(auth: AuthContext, ticketId: string): Promise<TicketEventDto[]> {
      return runInTransaction(async (tx) => {
        const ticket = await repo.findTicketFull(tx, ticketId);
        if (!ticket) {
          throw AppError.notFound('Ticket not found');
        }
        if (
          !isTicketOwner(auth, ticket) &&
          !isBranchStaff(auth, ticket.organizationId, ticket.branchId)
        ) {
          throw AppError.notFound('Ticket not found');
        }

        const events = await repo.findTicketEvents(tx, ticket.id);
        return events.map((ev) => ({
          id: ev.id,
          ticketId: ev.ticketId,
          fromStatus: ev.fromStatus,
          toStatus: ev.toStatus,
          actorType: ev.actorType,
          counterId: ev.counterId,
          callGeneration: ev.callGeneration,
          reason: ev.reason,
          createdAt: ev.createdAt.toISOString(),
        }));
      });
    },

    async transitionTicket(params: {
      auth: AuthContext;
      ticketId: string;
      targetStatus: TicketStatus;
      expectedVersion?: number;
      reason?: string;
      idempotencyKey?: string;
      requestId?: string;
    }): Promise<{ statusCode: number; body: { ticket: TicketDto }; replayed: boolean }> {
      const actorIdentity = getActorIdentity(params.auth);

      const result = await executeIdempotentTransaction<{ ticket: TicketDto }>({
        actorIdentity,
        endpoint: `POST /api/v1/tickets/${params.ticketId}/${params.targetStatus.toLowerCase()}`,
        idempotencyKey: params.idempotencyKey,
        payload: {
          ticketId: params.ticketId,
          targetStatus: params.targetStatus,
          expectedVersion: params.expectedVersion ?? null,
          reason: params.reason ?? null,
        },
        run: async (tx) => {
          const meta = await repo.findTicketMeta(tx, params.ticketId);
          if (!meta) {
            throw AppError.notFound('Ticket not found');
          }

          // Canonical lock ordering: counter (if assigned) -> queue -> ticket
          const lockedCounter = meta.counterId
            ? await repo.lockCounterForUpdate(tx, meta.counterId)
            : null;
          const lockedQueue = await repo.lockQueueForUpdate(tx, meta.queueId, meta.organizationId);
          const lockedTicket = await repo.lockTicketForUpdate(tx, params.ticketId);

          if (!lockedTicket || !lockedQueue) {
            throw AppError.notFound('Ticket not found');
          }

          if (lockedTicket.counter_id !== meta.counterId) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_OPTIMISTIC_LOCK,
              'Ticket assignment changed concurrently; please retry',
            );
          }

          const ownerAllowed = isTicketOwner(params.auth, {
            ownerUserId: lockedTicket.owner_user_id,
            ownerGuestSessionId: lockedTicket.owner_guest_session_id,
          });
          const staffAllowed = isBranchStaff(
            params.auth,
            lockedTicket.organization_id,
            lockedTicket.branch_id,
          );

          const customerAction =
            params.targetStatus === TICKET_STATUS.CANCELLED ||
            params.targetStatus === TICKET_STATUS.WAITING;

          if (customerAction) {
            if (!ownerAllowed && !staffAllowed) {
              throw AppError.notFound('Ticket not found');
            }
          } else if (!staffAllowed) {
            if (!ownerAllowed) {
              throw AppError.notFound('Ticket not found');
            }
            throw AppError.forbidden('Only branch staff may perform this ticket transition');
          }

          if (
            params.expectedVersion !== undefined &&
            lockedTicket.version !== params.expectedVersion
          ) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_OPTIMISTIC_LOCK,
              `Version mismatch: expected ${params.expectedVersion}, current ${lockedTicket.version}`,
            );
          }

          const svc = await repo.findServiceAndBranch(tx, lockedTicket.service_id);
          assertValidTicketTransition(lockedTicket.status, params.targetStatus, {
            allowRejoinOnNoShow: svc?.allowRejoinOnNoShow ?? false,
          });

          const now = new Date();
          const updateData: Parameters<typeof repo.updateTicket>[2] = {
            status: params.targetStatus,
          };

          let incrementArrivalSeq = false;
          let shouldReleaseCounter = false;

          if (params.targetStatus === TICKET_STATUS.SERVING) {
            updateData.servingStartedAt = now;
            updateData.noShowDeadlineAt = null;
          } else if (params.targetStatus === TICKET_STATUS.COMPLETED) {
            updateData.completedAt = now;
            shouldReleaseCounter = true;
          } else if (params.targetStatus === TICKET_STATUS.CANCELLED) {
            updateData.cancelledAt = now;
            updateData.noShowDeadlineAt = null;
            if (lockedTicket.counter_id) {
              shouldReleaseCounter = true;
            }
          } else if (params.targetStatus === TICKET_STATUS.NO_SHOW) {
            updateData.noShowAt = now;
            updateData.noShowDeadlineAt = null;
            if (lockedTicket.counter_id) {
              shouldReleaseCounter = true;
            }
          } else if (params.targetStatus === TICKET_STATUS.ABORTED) {
            updateData.abortedAt = now;
            updateData.abortReason = params.reason ?? 'Aborted by operator';
            shouldReleaseCounter = true;
          } else if (params.targetStatus === TICKET_STATUS.WAITING) {
            if (lockedQueue.status !== QUEUE_STATUS.OPEN) {
              throw AppError.conflict(
                ERROR_CODES.CONFLICT_QUEUE_CLOSED,
                'Cannot rejoin while queue is not OPEN',
              );
            }
            updateData.arrivalSequence = lockedQueue.next_arrival_sequence;
            updateData.counterId = null;
            updateData.noShowDeadlineAt = null;
            incrementArrivalSeq = true;
          }

          const updatedTicket = await repo.updateTicket(tx, lockedTicket.id, updateData);
          const updatedQueue = await repo.bumpQueueVersion(tx, lockedQueue.id, incrementArrivalSeq);

          let releasedCounterStatus: string | null = null;
          if (shouldReleaseCounter && lockedCounter) {
            const nextCounterStatus = lockedCounter.break_requested
              ? COUNTER_STATUS.BREAK
              : COUNTER_STATUS.AVAILABLE;
            const updatedCounter = await repo.updateCounterStatus(
              tx,
              lockedCounter.id,
              nextCounterStatus,
              false,
            );
            releasedCounterStatus = updatedCounter.status;
          }

          if (shouldReleaseCounter && lockedTicket.assigned_staff_id) {
            const assignedStaff = await tx.staffProfile.findUnique({
              where: { id: lockedTicket.assigned_staff_id },
            });
            if (assignedStaff && assignedStaff.isActive) {
              await tx.staffProfile.update({
                where: { id: assignedStaff.id },
                data: {
                  status: assignedStaff.breakRequested
                    ? STAFF_AVAILABILITY_STATUS.ON_BREAK
                    : STAFF_AVAILABILITY_STATUS.AVAILABLE,
                  breakRequested: false,
                  version: { increment: 1 },
                },
              });
            }
          }

          await repo.createTicketEvent(tx, {
            organizationId: updatedTicket.organizationId,
            ticketId: updatedTicket.id,
            fromStatus: lockedTicket.status,
            toStatus: params.targetStatus,
            actorType: params.auth.actorType,
            actorId:
              params.auth.actorType === 'user'
                ? (params.auth.user?.id ?? null)
                : (params.auth.guest?.id ?? null),
            counterId: updatedTicket.counterId,
            callGeneration: updatedTicket.callGeneration,
            reason: params.reason ?? null,
          });

          if (
            params.targetStatus === TICKET_STATUS.COMPLETED ||
            params.targetStatus === TICKET_STATUS.NO_SHOW ||
            params.targetStatus === TICKET_STATUS.ABORTED
          ) {
            const waitDurationSeconds =
              updatedTicket.servingStartedAt !== null
                ? Math.max(
                    0,
                    Math.round(
                      (updatedTicket.servingStartedAt.getTime() -
                        updatedTicket.joinedAt.getTime()) /
                        1000,
                    ),
                  )
                : null;
            const serviceDurationSeconds =
              params.targetStatus === TICKET_STATUS.COMPLETED &&
              updatedTicket.servingStartedAt !== null
                ? Math.max(
                    0,
                    Math.round((now.getTime() - updatedTicket.servingStartedAt.getTime()) / 1000),
                  )
                : null;

            await repo.createServiceRecord(tx, {
              organizationId: updatedTicket.organizationId,
              branchId: updatedTicket.branchId,
              serviceId: updatedTicket.serviceId,
              queueId: updatedTicket.queueId,
              counterId: updatedTicket.counterId,
              ticketId: updatedTicket.id,
              finalStatus: params.targetStatus,
              joinedAt: updatedTicket.joinedAt,
              calledAt: updatedTicket.calledAt,
              servingStartedAt: updatedTicket.servingStartedAt,
              endedAt: now,
              waitDurationSeconds,
              serviceDurationSeconds,
              estimatedServiceAt: updatedTicket.estimatedServiceAt,
            });

            await tx.appointment.updateMany({
              where: {
                organizationId: updatedTicket.organizationId,
                ticketId: updatedTicket.id,
                status: 'CHECKED_IN',
              },
              data: {
                status:
                  params.targetStatus === TICKET_STATUS.COMPLETED
                    ? 'COMPLETED'
                    : params.targetStatus === TICKET_STATUS.NO_SHOW
                      ? 'NO_SHOW'
                      : 'CANCELLED',
                completedAt: params.targetStatus === TICKET_STATUS.COMPLETED ? now : null,
                noShowAt: params.targetStatus === TICKET_STATUS.NO_SHOW ? now : null,
                cancelledAt: params.targetStatus === TICKET_STATUS.ABORTED ? now : null,
                version: { increment: 1 },
              },
            });

            // Only COMPLETED tickets update service EWMA duration (cancelled/aborted/no-show excluded)
            if (
              params.targetStatus === TICKET_STATUS.COMPLETED &&
              serviceDurationSeconds !== null &&
              svc
            ) {
              const nextEwma = updateEwmaDuration(
                svc.ewmaDurationSeconds,
                serviceDurationSeconds,
                svc.ewmaAlpha,
              );
              await tx.service.update({
                where: { id: svc.id },
                data: { ewmaDurationSeconds: nextEwma },
              });
            }
          }

          if (params.targetStatus === TICKET_STATUS.CANCELLED) {
            await tx.appointment.updateMany({
              where: {
                organizationId: updatedTicket.organizationId,
                ticketId: updatedTicket.id,
                status: 'CHECKED_IN',
              },
              data: {
                status: 'CANCELLED',
                cancelledAt: now,
                version: { increment: 1 },
              },
            });
          }

          if (params.targetStatus === TICKET_STATUS.ABORTED) {
            await auditRepo.write(tx, {
              organizationId: updatedTicket.organizationId,
              branchId: updatedTicket.branchId,
              actorUserId: params.auth.user?.id ?? null,
              action: 'ticket.aborted',
              resourceType: 'ticket',
              resourceId: updatedTicket.id,
              metadata: { reason: params.reason, displayToken: updatedTicket.displayToken },
              requestId: params.requestId ?? null,
            });
          }

          const peopleAhead =
            updatedTicket.status === TICKET_STATUS.WAITING
              ? await repo.countWaitingAhead(
                  tx,
                  updatedTicket.queueId,
                  updatedTicket.arrivalSequence,
                )
              : 0;
          const waitingCount = await repo.countWaitingInQueue(tx, updatedTicket.queueId);
          const branchSlug = svc?.branch.slug ?? '';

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
              peopleAhead,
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

          if (shouldReleaseCounter && lockedCounter && releasedCounterStatus) {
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

          return {
            statusCode: 200,
            body: {
              ticket: mapTicketDto({
                ticket: updatedTicket,
                counterName: lockedCounter?.name ?? null,
                peopleAhead,
                queueVersion: updatedQueue.version,
              }),
            },
          };
        },
      });

      if (!result.replayed) {
        hooks.onOutboxCommitted?.();
        hooks.getEtaScheduler?.()?.scheduleQueue(result.body.ticket.queueId);
      }
      return result;
    },

    async recallTicket(params: {
      auth: AuthContext;
      ticketId: string;
      expectedVersion?: number;
      idempotencyKey?: string;
      requestId?: string;
    }): Promise<{ statusCode: number; body: { ticket: TicketDto }; replayed: boolean }> {
      const actorIdentity = getActorIdentity(params.auth);

      const result = await executeIdempotentTransaction<{ ticket: TicketDto }>({
        actorIdentity,
        endpoint: `POST /api/v1/tickets/${params.ticketId}/recall`,
        idempotencyKey: params.idempotencyKey,
        payload: {
          ticketId: params.ticketId,
          expectedVersion: params.expectedVersion ?? null,
        },
        run: async (tx) => {
          const meta = await repo.findTicketMeta(tx, params.ticketId);
          if (!meta) throw AppError.notFound('Ticket not found');

          const lockedCounter = meta.counterId
            ? await repo.lockCounterForUpdate(tx, meta.counterId)
            : null;
          const lockedQueue = await repo.lockQueueForUpdate(tx, meta.queueId, meta.organizationId);
          const lockedTicket = await repo.lockTicketForUpdate(tx, params.ticketId);

          if (!lockedTicket || !lockedQueue) {
            throw AppError.notFound('Ticket not found');
          }

          assertBranchResourceAccess(
            params.auth,
            lockedTicket.organization_id,
            lockedTicket.branch_id,
            [ROLES.ORGANIZATION_OWNER, ROLES.BRANCH_MANAGER, ROLES.COUNTER_OPERATOR],
          );

          if (
            params.expectedVersion !== undefined &&
            lockedTicket.version !== params.expectedVersion
          ) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_OPTIMISTIC_LOCK,
              `Version mismatch: expected ${params.expectedVersion}, current ${lockedTicket.version}`,
            );
          }

          if (lockedTicket.status !== TICKET_STATUS.CALLED) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              'Only CALLED tickets can be recalled',
            );
          }

          const svc = await repo.findServiceAndBranch(tx, lockedTicket.service_id);
          const now = new Date();
          const noShowDeadlineAt = new Date(
            now.getTime() + (svc?.noShowGraceSeconds ?? 180) * 1000,
          );

          const updatedTicket = await repo.markTicketRecalled(
            tx,
            lockedTicket.id,
            now,
            noShowDeadlineAt,
          );

          await repo.createTicketEvent(tx, {
            organizationId: updatedTicket.organizationId,
            ticketId: updatedTicket.id,
            fromStatus: TICKET_STATUS.CALLED,
            toStatus: TICKET_STATUS.CALLED,
            actorType: params.auth.actorType,
            actorId: params.auth.user?.id ?? null,
            counterId: updatedTicket.counterId,
            callGeneration: updatedTicket.callGeneration,
            reason: `Recalled at desk (#${updatedTicket.recallCount})`,
          });

          const branchSlug = svc?.branch.slug ?? '';
          await outboxRepo.enqueue(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: updatedTicket.branchId,
            queueId: updatedTicket.queueId,
            ticketId: updatedTicket.id,
            eventType: SOCKET_EVENTS.TICKET_CALLED,
            aggregateType: 'ticket',
            aggregateId: updatedTicket.id,
            entityVersion: updatedTicket.version,
            rooms: [`ticket:${updatedTicket.id}`, `branch:${updatedTicket.branchId}`],
            payload: {
              ticketId: updatedTicket.id,
              displayToken: updatedTicket.displayToken,
              counterId: lockedCounter?.id ?? null,
              counterName: lockedCounter?.name ?? null,
              recallCount: updatedTicket.recallCount,
              callGeneration: updatedTicket.callGeneration,
              noShowDeadlineAt: noShowDeadlineAt.toISOString(),
              version: updatedTicket.version,
            },
          });

          await outboxRepo.enqueue(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: updatedTicket.branchId,
            ticketId: updatedTicket.id,
            eventType: SOCKET_EVENTS.DISPLAY_UPDATED,
            aggregateType: 'display',
            aggregateId: updatedTicket.branchId,
            entityVersion: lockedQueue.version,
            rooms: [`display:${branchSlug}`],
            payload: {
              ticketId: updatedTicket.id,
              displayToken: updatedTicket.displayToken,
              counterName: lockedCounter?.name ?? null,
              status: updatedTicket.status,
              recalled: true,
            },
          });

          return {
            statusCode: 200,
            body: {
              ticket: mapTicketDto({
                ticket: updatedTicket,
                counterName: lockedCounter?.name ?? null,
                organizationName: svc?.branch.organization.name,
                branchName: svc?.branch.name,
                branchAddress: svc?.branch.address,
                serviceName: svc?.name,
                peopleAhead: 0,
                queueVersion: lockedQueue.version,
              }),
            },
          };
        },
      });

      if (!result.replayed && result.body.ticket.noShowDeadlineAt) {
        await hooks.getJobScheduler?.()?.scheduleNoShow(
          {
            ticketId: result.body.ticket.id,
            callGeneration: result.body.ticket.callGeneration,
          },
          new Date(result.body.ticket.noShowDeadlineAt),
        );
        hooks.onOutboxCommitted?.();
        void notificationsService
          .dispatchTicketCalledAlert({
            ticketId: result.body.ticket.id,
            displayToken: result.body.ticket.displayToken,
            counterName: result.body.ticket.counterName,
            branchName: result.body.ticket.branchName,
            recallCount: result.body.ticket.recallCount,
          })
          .catch(() => undefined);
      }
      return result;
    },

    async transferTicket(params: {
      auth: AuthContext;
      ticketId: string;
      targetQueueId: string;
      targetStaffId: string | null;
      reason?: string;
      expectedVersion?: number;
      idempotencyKey?: string;
      requestId?: string;
    }): Promise<{ statusCode: number; body: { ticket: TicketDto }; replayed: boolean }> {
      const actorIdentity = getActorIdentity(params.auth);

      let sourceQueueIdForEta: string | null = null;
      const result = await executeIdempotentTransaction<{ ticket: TicketDto }>({
        actorIdentity,
        endpoint: `POST /api/v1/tickets/${params.ticketId}/transfer`,
        idempotencyKey: params.idempotencyKey,
        payload: {
          ticketId: params.ticketId,
          targetQueueId: params.targetQueueId,
          targetStaffId: params.targetStaffId,
          reason: params.reason ?? null,
          expectedVersion: params.expectedVersion ?? null,
        },
        run: async (tx) => {
          const meta = await repo.findTicketMeta(tx, params.ticketId);
          if (!meta) throw AppError.notFound('Ticket not found');
          sourceQueueIdForEta = meta.queueId;

          const lockedCounter = meta.counterId
            ? await repo.lockCounterForUpdate(tx, meta.counterId)
            : null;

          // Deterministic multi-queue lock ordering
          const queueIds = [...new Set([meta.queueId, params.targetQueueId])].sort();
          const lockedQueues = new Map<
            string,
            NonNullable<Awaited<ReturnType<typeof repo.lockQueueForUpdate>>>
          >();
          for (const qId of queueIds) {
            const q = await repo.lockQueueForUpdate(tx, qId, meta.organizationId);
            if (q) lockedQueues.set(qId, q);
          }

          const sourceQueue = lockedQueues.get(meta.queueId);
          const targetQueue = lockedQueues.get(params.targetQueueId);
          const lockedTicket = await repo.lockTicketForUpdate(tx, params.ticketId);

          if (!lockedTicket || !sourceQueue || !targetQueue) {
            throw AppError.notFound('Ticket or target queue not found');
          }

          assertBranchResourceAccess(
            params.auth,
            lockedTicket.organization_id,
            lockedTicket.branch_id,
            [ROLES.ORGANIZATION_OWNER, ROLES.BRANCH_MANAGER, ROLES.COUNTER_OPERATOR],
          );

          if (
            params.expectedVersion !== undefined &&
            lockedTicket.version !== params.expectedVersion
          ) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_OPTIMISTIC_LOCK,
              `Version mismatch: expected ${params.expectedVersion}, current ${lockedTicket.version}`,
            );
          }

          if (!['WAITING', 'CALLED', 'SERVING'].includes(lockedTicket.status)) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              `Cannot transfer ticket in ${lockedTicket.status} state`,
            );
          }

          if (targetQueue.status !== QUEUE_STATUS.OPEN) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_CLOSED,
              `Target queue is ${targetQueue.status} and cannot accept transfers`,
            );
          }

          const targetSvc = await repo.findServiceAndBranch(tx, targetQueue.service_id);
          if (!targetSvc || !targetSvc.isActive) {
            throw AppError.notFound('Target service is inactive');
          }

          if (params.targetStaffId) {
            const staffRow = await tx.staffProfile.findFirst({
              where: {
                id: params.targetStaffId,
                organizationId: meta.organizationId,
                isActive: true,
                serviceAssignments: { some: { serviceId: targetSvc.id } },
              },
            });
            if (!staffRow) {
              throw AppError.notFound(
                'Selected target staff member is not eligible for target queue',
              );
            }
          }

          const sameQueueTransfer = sourceQueue.id === targetQueue.id;
          const newTokenNumber = sameQueueTransfer
            ? lockedTicket.token_number
            : targetQueue.next_token_number;
          const newDisplayToken = sameQueueTransfer
            ? lockedTicket.display_token
            : `${targetSvc.code.toUpperCase()}-${String(newTokenNumber).padStart(3, '0')}`;
          const newArrivalSeq = targetQueue.next_arrival_sequence;

          const updatedTicket = await repo.updateTicket(tx, lockedTicket.id, {
            status: TICKET_STATUS.WAITING,
            branchId: targetQueue.branch_id,
            queueId: targetQueue.id,
            serviceId: targetQueue.service_id,
            tokenNumber: newTokenNumber,
            displayToken: newDisplayToken,
            arrivalSequence: newArrivalSeq,
            counterId: null,
            preferredStaffId: params.targetStaffId,
            assignedStaffId: null,
            servingStartedAt: null,
            noShowDeadlineAt: null,
          });

          if (!sameQueueTransfer) {
            await repo.bumpQueueVersion(tx, sourceQueue.id, false);
          }
          const updatedTargetQueue = await repo.bumpQueueVersion(tx, targetQueue.id, true);

          if (lockedCounter) {
            const nextCounterStatus = lockedCounter.break_requested
              ? COUNTER_STATUS.BREAK
              : COUNTER_STATUS.AVAILABLE;
            await repo.updateCounterStatus(tx, lockedCounter.id, nextCounterStatus, false);
          }

          if (lockedTicket.assigned_staff_id) {
            await tx.staffProfile.updateMany({
              where: { id: lockedTicket.assigned_staff_id, isActive: true },
              data: { status: STAFF_AVAILABILITY_STATUS.AVAILABLE, version: { increment: 1 } },
            });
          }

          await repo.createTicketEvent(tx, {
            organizationId: updatedTicket.organizationId,
            ticketId: updatedTicket.id,
            fromStatus: lockedTicket.status,
            toStatus: TICKET_STATUS.WAITING,
            actorType: params.auth.actorType,
            actorId: params.auth.user?.id ?? null,
            counterId: lockedCounter?.id ?? null,
            callGeneration: updatedTicket.callGeneration,
            reason: params.reason || `Transferred to ${targetSvc.name}`,
          });

          await auditRepo.write(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: updatedTicket.branchId,
            actorUserId: params.auth.user?.id ?? null,
            action: 'ticket.transferred',
            resourceType: 'ticket',
            resourceId: updatedTicket.id,
            metadata: {
              fromQueueId: sourceQueue.id,
              toQueueId: targetQueue.id,
              newDisplayToken,
              targetStaffId: params.targetStaffId,
            },
            requestId: params.requestId ?? null,
          });

          const peopleAhead = await repo.countWaitingAhead(
            tx,
            updatedTicket.queueId,
            updatedTicket.arrivalSequence,
          );

          await outboxRepo.enqueue(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: updatedTicket.branchId,
            queueId: updatedTicket.queueId,
            ticketId: updatedTicket.id,
            eventType: SOCKET_EVENTS.TICKET_UPDATED,
            aggregateType: 'ticket',
            aggregateId: updatedTicket.id,
            entityVersion: updatedTicket.version,
            rooms: [
              `ticket:${updatedTicket.id}`,
              `branch:${sourceQueue.branch_id}`,
              `branch:${targetQueue.branch_id}`,
            ],
            payload: {
              ticketId: updatedTicket.id,
              status: updatedTicket.status,
              queueId: updatedTicket.queueId,
              displayToken: updatedTicket.displayToken,
              version: updatedTicket.version,
              peopleAhead,
            },
          });

          await outboxRepo.enqueue(tx, {
            organizationId: updatedTicket.organizationId,
            branchId: targetQueue.branch_id,
            queueId: targetQueue.id,
            eventType: SOCKET_EVENTS.QUEUE_UPDATED,
            aggregateType: 'queue',
            aggregateId: targetQueue.id,
            entityVersion: updatedTargetQueue.version,
            rooms: [
              `queue:${targetQueue.id}`,
              `branch:${targetQueue.branch_id}`,
              `display:${targetSvc.branch.slug}`,
            ],
            payload: {
              queueId: targetQueue.id,
              version: updatedTargetQueue.version,
            },
          });

          return {
            statusCode: 200,
            body: {
              ticket: mapTicketDto({
                ticket: updatedTicket,
                counterName: null,
                organizationName: targetSvc.branch.organization.name,
                branchName: targetSvc.branch.name,
                branchAddress: targetSvc.branch.address,
                serviceName: targetSvc.name,
                peopleAhead,
                queueVersion: updatedTargetQueue.version,
              }),
            },
          };
        },
      });

      if (!result.replayed) {
        hooks.onOutboxCommitted?.();
        if (sourceQueueIdForEta) {
          hooks.getEtaScheduler?.()?.scheduleQueue(sourceQueueIdForEta);
        }
        hooks.getEtaScheduler?.()?.scheduleQueue(result.body.ticket.queueId);
      }
      return result;
    },

    async submitTicketFeedback(params: {
      auth: AuthContext;
      ticketId: string;
      rating: number;
      comment?: string;
    }): Promise<TicketDto> {
      const dto = await runInTransaction(async (tx) => {
        const ticket = await repo.findTicketFull(tx, params.ticketId);
        if (!ticket) {
          throw AppError.notFound('Ticket not found');
        }
        if (!isTicketOwner(params.auth, ticket)) {
          if (isBranchStaff(params.auth, ticket.organizationId, ticket.branchId)) {
            throw AppError.forbidden('Only the visitor who checked in can submit feedback');
          }
          throw AppError.notFound('Ticket not found');
        }
        if (ticket.status !== TICKET_STATUS.COMPLETED) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'Feedback can only be submitted after your service visit is completed',
          );
        }

        const updated = await tx.ticket.update({
          where: { id: ticket.id },
          data: {
            feedbackRating: params.rating,
            feedbackComment: params.comment?.trim() ? params.comment.trim() : null,
            feedbackSubmittedAt: new Date(),
            version: { increment: 1 },
          },
        });

        await outboxRepo.enqueue(tx, {
          organizationId: updated.organizationId,
          branchId: updated.branchId,
          queueId: updated.queueId,
          ticketId: updated.id,
          eventType: SOCKET_EVENTS.TICKET_UPDATED,
          aggregateType: 'ticket',
          aggregateId: updated.id,
          entityVersion: updated.version,
          rooms: [`ticket:${updated.id}`],
          payload: {
            ticketId: updated.id,
            feedbackRating: updated.feedbackRating,
            version: updated.version,
          },
        });

        return mapTicketDto({
          ticket: updated,
          counterName: ticket.counter?.name ?? null,
          preferredStaffName: ticket.preferredStaff?.displayName ?? null,
          assignedStaffName: ticket.assignedStaff?.displayName ?? null,
          organizationName: ticket.service.branch.organization.name,
          branchName: ticket.service.branch.name,
          branchAddress: ticket.service.branch.address,
          serviceName: ticket.service.name,
          peopleAhead: 0,
          queueVersion: ticket.queue.version,
        });
      });

      hooks.onOutboxCommitted?.();
      return dto;
    },
  };
}
