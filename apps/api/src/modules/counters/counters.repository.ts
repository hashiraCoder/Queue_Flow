import type { CounterStatus } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createCountersRepository() {
  return {
    findBranch(db: DbClient, branchId: string) {
      return db.branch.findUnique({ where: { id: branchId } });
    },

    listByBranch(db: DbClient, organizationId: string, branchId: string) {
      return db.counter.findMany({
        where: { organizationId, branchId },
        include: { counterServices: { select: { serviceId: true } } },
        orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
      });
    },

    findById(db: DbClient, id: string) {
      return db.counter.findUnique({
        where: { id },
        include: { counterServices: { select: { serviceId: true } } },
      });
    },

    findByBranchName(db: DbClient, branchId: string, name: string) {
      return db.counter.findUnique({
        where: { branchId_name: { branchId, name } },
      });
    },

    findBranchServicesByIds(
      db: DbClient,
      organizationId: string,
      branchId: string,
      serviceIds: string[],
    ) {
      return db.service.findMany({
        where: {
          organizationId,
          branchId,
          id: { in: serviceIds },
          isActive: true,
        },
        select: { id: true },
      });
    },

    findActiveMemberInOrg(db: DbClient, organizationId: string, userId: string) {
      return db.membership.findFirst({
        where: {
          organizationId,
          userId,
          isActive: true,
        },
      });
    },

    async createCounterWithServices(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        name: string;
        activeServiceId: string | null;
        assignedOperatorUserId: string | null;
        serviceIds: string[];
      },
    ) {
      const counter = await db.counter.create({
        data: {
          organizationId: data.organizationId,
          branchId: data.branchId,
          name: data.name,
          activeServiceId: data.activeServiceId,
          assignedOperatorUserId: data.assignedOperatorUserId,
        },
      });

      if (data.serviceIds.length > 0) {
        await db.counterService.createMany({
          data: data.serviceIds.map((serviceId) => ({
            organizationId: data.organizationId,
            branchId: data.branchId,
            counterId: counter.id,
            serviceId,
          })),
        });
      }

      return db.counter.findUniqueOrThrow({
        where: { id: counter.id },
        include: { counterServices: { select: { serviceId: true } } },
      });
    },

    async replaceCounterServices(
      db: DbClient,
      organizationId: string,
      branchId: string,
      counterId: string,
      serviceIds: string[],
    ) {
      await db.counterService.deleteMany({
        where: { organizationId, branchId, counterId },
      });
      await db.counterService.createMany({
        data: serviceIds.map((serviceId) => ({
          organizationId,
          branchId,
          counterId,
          serviceId,
        })),
      });
    },

    update(
      db: DbClient,
      id: string,
      organizationId: string,
      data: {
        name?: string;
        activeServiceId?: string | null;
        assignedOperatorUserId?: string | null;
        status?: CounterStatus;
        breakRequested?: boolean;
        isActive?: boolean;
        versionIncrement?: boolean;
      },
    ) {
      return db.counter.updateMany({
        where: { id, organizationId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.activeServiceId !== undefined ? { activeServiceId: data.activeServiceId } : {}),
          ...(data.assignedOperatorUserId !== undefined
            ? { assignedOperatorUserId: data.assignedOperatorUserId }
            : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.breakRequested !== undefined ? { breakRequested: data.breakRequested } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.versionIncrement ? { version: { increment: 1 } } : {}),
        },
      });
    },
  };
}
