import {
  COUNTER_STATUS,
  ERROR_CODES,
  ROLES,
  SOCKET_EVENTS,
  type CounterDto,
  type CounterStatus,
} from '@queueflow/shared-types';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { assertBranchResourceAccess } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import { createOutboxRepository } from '../outbox/outbox.repository.js';
import { createCountersRepository } from './counters.repository.js';

function toCounterDto(row: {
  id: string;
  organizationId: string;
  branchId: string;
  name: string;
  status: CounterStatus;
  activeServiceId: string | null;
  assignedOperatorUserId: string | null;
  breakRequested: boolean;
  version: number;
  isActive: boolean;
  counterServices: Array<{ serviceId: string }>;
  createdAt: Date;
  updatedAt: Date;
}): CounterDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    branchId: row.branchId,
    name: row.name,
    status: row.status,
    activeServiceId: row.activeServiceId,
    assignedOperatorUserId: row.assignedOperatorUserId,
    breakRequested: row.breakRequested,
    version: row.version,
    isActive: row.isActive,
    serviceIds: row.counterServices.map((cs) => cs.serviceId),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createCountersService(
  repo = createCountersRepository(),
  auditRepo = createAuditRepository(),
  outboxRepo = createOutboxRepository(),
  hooks: { onOutboxCommitted?: () => void; getEtaScheduler?: () => EtaScheduler | undefined } = {},
) {
  return {
    async listBranchCounters(
      auth: AuthContext | undefined,
      branchId: string,
    ): Promise<CounterDto[]> {
      const branch = await runInTransaction((tx) => repo.findBranch(tx, branchId));
      if (!branch) throw AppError.notFound('Branch not found');
      assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
        ROLES.ORGANIZATION_OWNER,
        ROLES.BRANCH_MANAGER,
        ROLES.COUNTER_OPERATOR,
      ]);

      const rows = await runInTransaction((tx) =>
        repo.listByBranch(tx, branch.organizationId, branch.id),
      );
      return rows.map(toCounterDto);
    },

    async createCounter(
      auth: AuthContext | undefined,
      branchId: string,
      input: {
        name: string;
        serviceIds: string[];
        activeServiceId?: string | null;
        assignedOperatorUserId?: string | null;
      },
      requestId?: string,
    ): Promise<CounterDto> {
      const uniqueServiceIds = [...new Set(input.serviceIds)];
      if (input.activeServiceId && !uniqueServiceIds.includes(input.activeServiceId)) {
        throw AppError.badRequest('activeServiceId must be included in counter serviceIds');
      }

      return runInTransaction(async (tx) => {
        const branch = await repo.findBranch(tx, branchId);
        if (!branch || !branch.isActive) {
          throw AppError.notFound('Branch not found');
        }
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const existingName = await repo.findByBranchName(tx, branch.id, input.name);
        if (existingName) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
            `Counter "${input.name}" already exists in this branch`,
          );
        }

        const validServices = await repo.findBranchServicesByIds(
          tx,
          branch.organizationId,
          branch.id,
          uniqueServiceIds,
        );
        if (validServices.length !== uniqueServiceIds.length) {
          throw AppError.notFound('One or more services do not belong to this branch');
        }

        if (input.assignedOperatorUserId) {
          const opMember = await repo.findActiveMemberInOrg(
            tx,
            branch.organizationId,
            input.assignedOperatorUserId,
          );
          if (!opMember || (opMember.branchId && opMember.branchId !== branch.id)) {
            throw AppError.notFound('Assigned operator is not a valid member of this branch');
          }
        }

        const created = await repo.createCounterWithServices(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          name: input.name,
          activeServiceId: input.activeServiceId ?? uniqueServiceIds[0] ?? null,
          assignedOperatorUserId: input.assignedOperatorUserId ?? null,
          serviceIds: uniqueServiceIds,
        });

        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'counter.created',
          resourceType: 'counter',
          resourceId: created.id,
          metadata: { name: created.name, serviceIds: uniqueServiceIds },
          requestId: requestId ?? null,
        });

        return toCounterDto(created);
      });
    },

    async updateCounter(
      auth: AuthContext | undefined,
      counterId: string,
      input: {
        name?: string;
        serviceIds?: string[];
        assignedOperatorUserId?: string | null;
        isActive?: boolean;
      },
      requestId?: string,
    ): Promise<CounterDto> {
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, counterId);
        if (!existing) throw AppError.notFound('Counter not found');
        assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        let nextActiveServiceId: string | null | undefined = undefined;
        if (input.serviceIds) {
          const uniqueIds = [...new Set(input.serviceIds)];
          const validServices = await repo.findBranchServicesByIds(
            tx,
            existing.organizationId,
            existing.branchId,
            uniqueIds,
          );
          if (validServices.length !== uniqueIds.length) {
            throw AppError.notFound('One or more services do not belong to this branch');
          }
          await repo.replaceCounterServices(
            tx,
            existing.organizationId,
            existing.branchId,
            existing.id,
            uniqueIds,
          );
          if (existing.activeServiceId && !uniqueIds.includes(existing.activeServiceId)) {
            nextActiveServiceId = null;
          }
        }

        if (input.assignedOperatorUserId) {
          const opMember = await repo.findActiveMemberInOrg(
            tx,
            existing.organizationId,
            input.assignedOperatorUserId,
          );
          if (!opMember || (opMember.branchId && opMember.branchId !== existing.branchId)) {
            throw AppError.notFound('Assigned operator is not a valid member of this branch');
          }
        }

        await repo.update(tx, existing.id, existing.organizationId, {
          name: input.name,
          assignedOperatorUserId: input.assignedOperatorUserId,
          activeServiceId: nextActiveServiceId,
          isActive: input.isActive,
          versionIncrement: true,
        });

        const updated = await repo.findById(tx, existing.id);
        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'counter.updated',
          resourceType: 'counter',
          resourceId: existing.id,
          metadata: { changes: input },
          requestId: requestId ?? null,
        });
        return toCounterDto(updated!);
      });
    },

    async updateCounterStatus(
      auth: AuthContext | undefined,
      counterId: string,
      input: {
        status: CounterStatus;
        activeServiceId?: string | null;
        breakRequested?: boolean;
      },
      requestId?: string,
    ): Promise<CounterDto> {
      const outcome = await runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, counterId);
        if (!existing || !existing.isActive) throw AppError.notFound('Counter not found');
        assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);

        const configuredIds = new Set(existing.counterServices.map((cs) => cs.serviceId));
        if (input.activeServiceId && !configuredIds.has(input.activeServiceId)) {
          throw AppError.badRequest(
            'Counter can only activate a service assigned in counter_services',
          );
        }

        const effectiveActiveServiceId =
          input.activeServiceId !== undefined ? input.activeServiceId : existing.activeServiceId;

        if (input.status === COUNTER_STATUS.AVAILABLE && !effectiveActiveServiceId) {
          throw AppError.badRequest(
            'Counter must have one active service selected before going AVAILABLE',
          );
        }

        let targetStatus = input.status;
        let targetBreakRequested =
          input.breakRequested ??
          (input.status === COUNTER_STATUS.BREAK ? false : existing.breakRequested);

        // Busy counter requesting break finishes current assignment before going unavailable
        if (existing.status === COUNTER_STATUS.BUSY && input.status === COUNTER_STATUS.BREAK) {
          const activeTicket = await tx.ticket.findFirst({
            where: { counterId: existing.id, status: { in: ['CALLED', 'SERVING'] } },
            select: { id: true },
          });
          if (activeTicket) {
            targetStatus = COUNTER_STATUS.BUSY;
            targetBreakRequested = true;
          }
        }

        await repo.update(tx, existing.id, existing.organizationId, {
          status: targetStatus,
          activeServiceId: input.activeServiceId,
          breakRequested: targetBreakRequested,
          versionIncrement: true,
        });

        const updated = await repo.findById(tx, existing.id);
        await outboxRepo.enqueue(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          eventType: SOCKET_EVENTS.COUNTER_STATUS_CHANGED,
          aggregateType: 'counter',
          aggregateId: existing.id,
          entityVersion: updated!.version,
          rooms: [`branch:${existing.branchId}`],
          payload: {
            counterId: existing.id,
            status: updated!.status,
            breakRequested: updated!.breakRequested,
            activeServiceId: updated!.activeServiceId,
          },
        });

        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'counter.status_changed',
          resourceType: 'counter',
          resourceId: existing.id,
          metadata: {
            status: updated!.status,
            breakRequested: updated!.breakRequested,
            activeServiceId: effectiveActiveServiceId,
          },
          requestId: requestId ?? null,
        });

        return {
          dto: toCounterDto(updated!),
          previousServiceId: existing.activeServiceId,
          nextServiceId: updated!.activeServiceId,
        };
      });

      hooks.onOutboxCommitted?.();
      if (outcome.previousServiceId) {
        hooks
          .getEtaScheduler?.()
          ?.scheduleBranchService(outcome.dto.branchId, outcome.previousServiceId);
      }
      if (outcome.nextServiceId && outcome.nextServiceId !== outcome.previousServiceId) {
        hooks
          .getEtaScheduler?.()
          ?.scheduleBranchService(outcome.dto.branchId, outcome.nextServiceId);
      }

      return outcome.dto;
    },

    async deactivateCounter(
      auth: AuthContext | undefined,
      counterId: string,
      requestId?: string,
    ): Promise<void> {
      await runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, counterId);
        if (!existing || !existing.isActive) throw AppError.notFound('Counter not found');
        assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        await repo.update(tx, existing.id, existing.organizationId, {
          isActive: false,
          status: COUNTER_STATUS.OFFLINE,
          versionIncrement: true,
        });

        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'counter.deactivated',
          resourceType: 'counter',
          resourceId: existing.id,
          requestId: requestId ?? null,
        });
      });
    },
  };
}
