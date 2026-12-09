import type { Role } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createMembershipsRepository() {
  return {
    listByOrganization(db: DbClient, organizationId: string, branchId?: string | null) {
      return db.membership.findMany({
        where: {
          organizationId,
          ...(branchId ? { branchId } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              displayName: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });
    },

    findInOrg(db: DbClient, organizationId: string, memberId: string) {
      return db.membership.findFirst({
        where: { id: memberId, organizationId },
      });
    },

    countActiveOwners(db: DbClient, organizationId: string) {
      return db.membership.count({
        where: {
          organizationId,
          role: 'ORGANIZATION_OWNER',
          isActive: true,
        },
      });
    },

    findBranchInOrg(db: DbClient, organizationId: string, branchId: string) {
      return db.branch.findFirst({
        where: { id: branchId, organizationId, isActive: true },
      });
    },

    update(
      db: DbClient,
      memberId: string,
      data: { role?: Role; branchId?: string | null; isActive?: boolean },
    ) {
      return db.membership.update({
        where: { id: memberId },
        data,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              displayName: true,
            },
          },
        },
      });
    },
  };
}
