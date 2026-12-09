import {
  BRANCH_OPERATIONAL_STATUS,
  ERROR_CODES,
  QUEUE_STATUS,
  ROLES,
  SERVICE_AVAILABILITY_STATUS,
  SOCKET_EVENTS,
  TICKET_STATUS,
  VISIT_TYPES,
  resolveIndustryTemplate,
  type IndustryFeatureFlags,
  type IntakeFieldType,
  type QueueDto,
  type QueueStatus,
  type TicketDto,
  type VisitType,
} from '@queueflow/shared-types';
import type { Prisma } from '../../generated/prisma/client.js';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { executeIdempotentTransaction, getActorIdentity } from '../../shared/idempotency.js';
import { assertBranchResourceAccess } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import { createOutboxRepository } from '../outbox/outbox.repository.js';
import { validateDynamicIntake } from '../services/intake-validator.js';
import { createQueuesRepository } from './queues.repository.js';

function formatDisplayToken(serviceCode: string, tokenNumber: number): string {
  return `${serviceCode.toUpperCase()}-${String(tokenNumber).padStart(3, '0')}`;
}

function toQueueDto(
  row: {
    id: string;
    organizationId: string;
    branchId: string;
    serviceId: string;
    name: string;
    status: QueueStatus;
    version: number;
    openedAt: Date | null;
    closedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  },
  counts: Record<string, number>,
): QueueDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    branchId: row.branchId,
    serviceId: row.serviceId,
    name: row.name,
    status: row.status,
    version: row.version,
    waitingCount: counts[TICKET_STATUS.WAITING] ?? 0,
    calledCount: counts[TICKET_STATUS.CALLED] ?? 0,
    servingCount: counts[TICKET_STATUS.SERVING] ?? 0,
    openedAt: row.openedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createQueuesService(
  repo = createQueuesRepository(),
  outboxRepo = createOutboxRepository(),
  auditRepo = createAuditRepository(),
  hooks: { onOutboxCommitted?: () => void; getEtaScheduler?: () => EtaScheduler | undefined } = {},
) {
  return {
    async createQueue(
      auth: AuthContext | undefined,
      serviceId: string,
      input: { name: string },
      requestId?: string,
    ): Promise<QueueDto> {
      const dto = await runInTransaction(async (tx) => {
        const svc = await repo.findServiceWithBranch(tx, serviceId);
        if (!svc || !svc.isActive || !svc.branch.isActive) {
          throw AppError.notFound('Service not found');
        }
        assertBranchResourceAccess(auth, svc.organizationId, svc.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const created = await repo.createQueue(tx, {
          organizationId: svc.organizationId,
          branchId: svc.branchId,
          serviceId: svc.id,
          name: input.name,
        });

        await outboxRepo.enqueue(tx, {
          organizationId: created.organizationId,
          branchId: created.branchId,
          queueId: created.id,
          eventType: SOCKET_EVENTS.QUEUE_UPDATED,
          aggregateType: 'queue',
          aggregateId: created.id,
          entityVersion: created.version,
          rooms: [
            `queue:${created.id}`,
            `branch:${created.branchId}`,
            `display:${svc.branch.slug}`,
          ],
          payload: {
            queueId: created.id,
            status: created.status,
            version: created.version,
            waitingCount: 0,
          },
        });

        await auditRepo.write(tx, {
          organizationId: created.organizationId,
          branchId: created.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'queue.created',
          resourceType: 'queue',
          resourceId: created.id,
          metadata: { serviceId: svc.id, name: created.name },
          requestId: requestId ?? null,
        });

        return toQueueDto(created, {});
      });
      hooks.onOutboxCommitted?.();
      return dto;
    },

    async listBranchQueues(auth: AuthContext | undefined, branchId: string): Promise<QueueDto[]> {
      return runInTransaction(async (tx) => {
        const branch = await tx.branch.findUnique({ where: { id: branchId } });
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);

        const queues = await repo.listByBranch(tx, branch.organizationId, branch.id);
        const dtos: QueueDto[] = [];
        for (const q of queues) {
          const counts = await repo.countByStatus(tx, q.id);
          dtos.push(toQueueDto(q, counts));
        }
        return dtos;
      });
    },

    async getQueueSnapshot(auth: AuthContext | undefined, queueId: string): Promise<QueueDto> {
      return runInTransaction(async (tx) => {
        const queue = await repo.findQueueWithDetails(tx, queueId);
        if (!queue) {
          throw AppError.notFound('Queue not found');
        }
        if (auth?.actorType === 'user' && auth.user && auth.user.memberships.length > 0) {
          const isMember = auth.user.memberships.some(
            (m) => m.organizationId === queue.organizationId,
          );
          if (!isMember && (!queue.service.isActive || !queue.service.branch.isActive)) {
            throw AppError.notFound('Queue not found');
          }
        }
        const counts = await repo.countByStatus(tx, queue.id);
        return toQueueDto(queue, counts);
      });
    },

    async transitionQueueStatus(
      auth: AuthContext | undefined,
      queueId: string,
      action: 'open' | 'pause' | 'resume' | 'close',
      requestId?: string,
    ): Promise<QueueDto> {
      const dto = await runInTransaction(async (tx) => {
        const locked = await repo.lockQueueForUpdate(tx, queueId);
        if (!locked) {
          throw AppError.notFound('Queue not found');
        }

        assertBranchResourceAccess(auth, locked.organization_id, locked.branch_id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);

        const details = await repo.findQueueWithDetails(tx, queueId);
        const branchSlug = details!.service.branch.slug;

        let targetStatus: QueueStatus;
        const timestamps: { openedAt?: Date; closedAt?: Date | null } = {};

        if (action === 'open') {
          if (locked.status === QUEUE_STATUS.OPEN) {
            throw AppError.conflict(ERROR_CODES.CONFLICT_STATE_TRANSITION, 'Queue is already OPEN');
          }
          targetStatus = QUEUE_STATUS.OPEN;
          timestamps.openedAt = new Date();
          timestamps.closedAt = null;
        } else if (action === 'pause') {
          if (locked.status !== QUEUE_STATUS.OPEN) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              `Cannot pause queue in ${locked.status} state`,
            );
          }
          targetStatus = QUEUE_STATUS.PAUSED;
        } else if (action === 'resume') {
          if (locked.status !== QUEUE_STATUS.PAUSED) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              `Cannot resume queue in ${locked.status} state`,
            );
          }
          targetStatus = QUEUE_STATUS.OPEN;
        } else {
          if (locked.status === QUEUE_STATUS.CLOSED) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              'Queue is already CLOSED',
            );
          }
          targetStatus = QUEUE_STATUS.CLOSED;
          timestamps.closedAt = new Date();
        }

        const updated = await repo.updateQueueStatus(tx, locked.id, targetStatus, timestamps);
        const counts = await repo.countByStatus(tx, locked.id);

        await outboxRepo.enqueue(tx, {
          organizationId: updated.organizationId,
          branchId: updated.branchId,
          queueId: updated.id,
          eventType:
            targetStatus === QUEUE_STATUS.CLOSED
              ? SOCKET_EVENTS.QUEUE_CLOSED
              : SOCKET_EVENTS.QUEUE_UPDATED,
          aggregateType: 'queue',
          aggregateId: updated.id,
          entityVersion: updated.version,
          rooms: [`queue:${updated.id}`, `branch:${updated.branchId}`, `display:${branchSlug}`],
          payload: {
            queueId: updated.id,
            status: updated.status,
            version: updated.version,
            waitingCount: counts[TICKET_STATUS.WAITING] ?? 0,
          },
        });

        await auditRepo.write(tx, {
          organizationId: updated.organizationId,
          branchId: updated.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: `queue.${action}`,
          resourceType: 'queue',
          resourceId: updated.id,
          metadata: { from: locked.status, to: targetStatus },
          requestId: requestId ?? null,
        });

        return toQueueDto(updated, counts);
      });
      hooks.onOutboxCommitted?.();
      hooks.getEtaScheduler?.()?.scheduleQueue(dto.id);
      return dto;
    },

    async joinQueue(params: {
      auth: AuthContext;
      queueId: string;
      idempotencyKey?: string;
      payload: {
        notes?: string;
        customerDisplayName?: string;
        visitType?: VisitType;
        preferredStaffId?: string | null;
        intakeData?: Record<string, unknown>;
      };
    }): Promise<{ statusCode: number; body: { ticket: TicketDto }; replayed: boolean }> {
      const actorIdentity = getActorIdentity(params.auth);
      const joinPayload = params.payload ?? {};

      const result = await executeIdempotentTransaction({
        actorIdentity,
        endpoint: `POST /api/v1/queues/${params.queueId}/join`,
        idempotencyKey: params.idempotencyKey,
        payload: { queueId: params.queueId, body: joinPayload },
        run: async (tx) => {
          const lockedQueue = await repo.lockQueueForUpdate(tx, params.queueId);
          if (!lockedQueue) {
            throw AppError.notFound('Queue not found');
          }

          const details = await repo.findQueueWithDetails(tx, lockedQueue.id);
          if (
            !details ||
            !details.service.isActive ||
            !details.service.branch.isActive ||
            !details.service.branch.organization.isActive
          ) {
            throw AppError.notFound('Queue service is unavailable');
          }

          const branch = details.service.branch;
          const org = branch.organization;

          if (branch.operationalStatus !== BRANCH_OPERATIONAL_STATUS.OPEN) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_CLOSED,
              branch.temporaryClosureReason ||
                `This location is currently ${branch.operationalStatus.toLowerCase().replace(/_/g, ' ')}`,
            );
          }

          if (details.service.availabilityStatus !== SERVICE_AVAILABILITY_STATUS.AVAILABLE) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_CLOSED,
              `Service "${details.service.name}" is currently ${details.service.availabilityStatus.toLowerCase()}`,
            );
          }

          const requestedVisitType: VisitType = joinPayload.visitType ?? VISIT_TYPES.WALK_IN;
          if (
            !details.service.walkInEnabled &&
            (requestedVisitType === VISIT_TYPES.WALK_IN || requestedVisitType === VISIT_TYPES.KIOSK)
          ) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_CLOSED,
              'Walk-in check-in is currently disabled for this service',
            );
          }

          if (lockedQueue.status !== QUEUE_STATUS.OPEN) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_CLOSED,
              `Queue is currently ${lockedQueue.status} and not accepting joins`,
            );
          }

          const template = resolveIndustryTemplate(
            org.industry,
            org.featureOverrides as Partial<IndustryFeatureFlags> | null,
          );

          let preferredStaffName: string | null = null;
          const preferredStaffId = joinPayload.preferredStaffId ?? null;
          if (preferredStaffId) {
            if (!details.service.allowStaffSelection || !template.features.enableStaffSelection) {
              throw AppError.badRequest(
                `Preferred ${template.terminology.staffLabel.toLowerCase()} selection is disabled for this service`,
              );
            }
            const staffRow = await repo.findPreferredStaffForService(
              tx,
              org.id,
              branch.id,
              details.service.id,
              preferredStaffId,
            );
            if (!staffRow) {
              throw AppError.notFound(
                `Selected ${template.terminology.staffLabel.toLowerCase()} is not eligible for this service`,
              );
            }
            preferredStaffName = staffRow.displayName;
          }

          const validatedIntake = validateDynamicIntake(
            details.service.intakeFields.map((f) => ({
              key: f.key,
              label: f.label,
              fieldType: f.fieldType as IntakeFieldType,
              required: f.required,
              options: Array.isArray(f.optionsJson) ? (f.optionsJson as string[]) : [],
              isActive: f.isActive,
            })),
            joinPayload.intakeData,
          );

          const activeCount = await repo.countActiveTicketsInQueue(tx, lockedQueue.id);
          if (
            details.service.maxQueueCapacity !== null &&
            activeCount >= details.service.maxQueueCapacity
          ) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_QUEUE_FULL,
              'Queue has reached maximum active capacity',
            );
          }

          // Staff-assisted and kiosk entries should be allowed per distinct walk-in without blocking the staff/kiosk operator account
          const enforceDuplicateGuard =
            details.service.oneActiveTicketPerCustomer &&
            requestedVisitType !== VISIT_TYPES.STAFF_ASSISTED &&
            requestedVisitType !== VISIT_TYPES.KIOSK;

          if (enforceDuplicateGuard) {
            const existingActive = await repo.findActiveCustomerTicketInQueue(
              tx,
              lockedQueue.id,
              actorIdentity,
            );
            if (existingActive) {
              throw AppError.conflict(
                ERROR_CODES.CONFLICT_DUPLICATE_ACTIVE_TICKET,
                'You already hold an active ticket in this queue',
                { existingTicketId: existingActive.id, displayToken: existingActive.displayToken },
              );
            }
          }

          const customerDisplayName =
            joinPayload.customerDisplayName?.trim() ||
            (params.auth.actorType === 'user'
              ? params.auth.user?.displayName
              : params.auth.guest?.displayLabel) ||
            null;

          const tokenNumber = lockedQueue.next_token_number;
          const arrivalSequence = lockedQueue.next_arrival_sequence;
          const displayToken = formatDisplayToken(details.service.code, tokenNumber);

          const updatedQueue = await repo.allocateSequenceAndBumpVersion(tx, lockedQueue.id);

          const ticket = await repo.createTicket(tx, {
            organizationId: lockedQueue.organization_id,
            branchId: lockedQueue.branch_id,
            queueId: lockedQueue.id,
            serviceId: lockedQueue.service_id,
            tokenNumber,
            displayToken,
            arrivalSequence,
            visitType: requestedVisitType,
            customerDisplayName,
            intakeData: validatedIntake as Prisma.InputJsonValue | undefined,
            preferredStaffId,
            ownerUserId: params.auth.actorType === 'user' ? (params.auth.user?.id ?? null) : null,
            ownerGuestSessionId:
              params.auth.actorType === 'guest' ? (params.auth.guest?.id ?? null) : null,
            ownerKey: actorIdentity,
            enforceOneActivePerCustomer: enforceDuplicateGuard,
          });

          await repo.createTicketEvent(tx, {
            organizationId: ticket.organizationId,
            ticketId: ticket.id,
            fromStatus: null,
            toStatus: TICKET_STATUS.WAITING,
            actorType: params.auth.actorType,
            actorId:
              params.auth.actorType === 'user'
                ? (params.auth.user?.id ?? null)
                : (params.auth.guest?.id ?? null),
          });

          const peopleAhead = await repo.countWaitingAhead(
            tx,
            lockedQueue.id,
            ticket.arrivalSequence,
          );

          await outboxRepo.enqueue(tx, {
            organizationId: ticket.organizationId,
            branchId: ticket.branchId,
            queueId: ticket.queueId,
            ticketId: ticket.id,
            eventType: SOCKET_EVENTS.QUEUE_UPDATED,
            aggregateType: 'queue',
            aggregateId: ticket.queueId,
            entityVersion: updatedQueue.version,
            rooms: [
              `queue:${ticket.queueId}`,
              `branch:${ticket.branchId}`,
              `display:${branch.slug}`,
            ],
            payload: {
              queueId: ticket.queueId,
              version: updatedQueue.version,
              waitingCount: peopleAhead + 1,
            },
          });

          await outboxRepo.enqueue(tx, {
            organizationId: ticket.organizationId,
            branchId: ticket.branchId,
            queueId: ticket.queueId,
            ticketId: ticket.id,
            eventType: SOCKET_EVENTS.TICKET_UPDATED,
            aggregateType: 'ticket',
            aggregateId: ticket.id,
            entityVersion: ticket.version,
            rooms: [`ticket:${ticket.id}`, `branch:${ticket.branchId}`],
            payload: {
              ticketId: ticket.id,
              status: ticket.status,
              version: ticket.version,
              peopleAhead,
            },
          });

          const ticketDto: TicketDto = {
            id: ticket.id,
            organizationId: ticket.organizationId,
            branchId: ticket.branchId,
            queueId: ticket.queueId,
            serviceId: ticket.serviceId,
            tokenNumber: ticket.tokenNumber,
            displayToken: ticket.displayToken,
            arrivalSequence: ticket.arrivalSequence,
            status: ticket.status,
            visitType: ticket.visitType,
            customerDisplayName: ticket.customerDisplayName,
            intakeData: (ticket.intakeData as Record<string, unknown> | null) ?? null,
            counterId: null,
            counterName: null,
            preferredStaffId: ticket.preferredStaffId,
            preferredStaffName,
            assignedStaffId: null,
            assignedStaffName: null,
            organizationName: org.name,
            branchName: branch.name,
            branchAddress: branch.address,
            serviceName: details.service.name,
            recallCount: ticket.recallCount,
            lastRecalledAt: null,
            transferredFromTicketId: null,
            callGeneration: ticket.callGeneration,
            version: ticket.version,
            peopleAhead,
            joinedAt: ticket.joinedAt.toISOString(),
            calledAt: null,
            servingStartedAt: null,
            completedAt: null,
            cancelledAt: null,
            noShowAt: null,
            abortedAt: null,
            noShowDeadlineAt: null,
            abortReason: null,
            estimatedWaitSeconds: null,
            estimatedServiceAt: null,
            etaCalculatedAt: null,
            queueVersion: updatedQueue.version,
          };

          return {
            statusCode: 201,
            body: { ticket: ticketDto },
          };
        },
      });
      if (!result.replayed) {
        hooks.onOutboxCommitted?.();
        hooks.getEtaScheduler?.()?.scheduleQueue(result.body.ticket.queueId);
      }
      return result;
    },
  };
}
