import { ERROR_CODES, ROLES, type OrganizationMemberDto, type Role } from '@queueflow/shared-types';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { assertOrgRoles } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import { createMembershipsRepository } from './memberships.repository.js';

export function createMembershipsService(
  repo = createMembershipsRepository(),
  auditRepo = createAuditRepository(),
) {
  return {
    async listMembers(
      auth: AuthContext | undefined,
      organizationId: string,
    ): Promise<OrganizationMemberDto[]> {
      const access = assertOrgRoles(auth, organizationId, [
        ROLES.ORGANIZATION_OWNER,
        ROLES.BRANCH_MANAGER,
      ]);

      const rows = await runInTransaction((tx) =>
        repo.listByOrganization(tx, organizationId, access.branchId),
      );

      return rows.map((m) => ({
        id: m.id,
        organizationId: m.organizationId,
        userId: m.userId,
        username: m.user.username,
        email: m.user.email,
        displayName: m.user.displayName,
        branchId: m.branchId,
        role: m.role,
        isActive: m.isActive,
        createdAt: m.createdAt.toISOString(),
      }));
    },

    async updateMember(
      auth: AuthContext | undefined,
      organizationId: string,
      memberId: string,
      input: { role?: Role; branchId?: string | null; isActive?: boolean },
      requestId?: string,
    ): Promise<OrganizationMemberDto> {
      assertOrgRoles(auth, organizationId, [ROLES.ORGANIZATION_OWNER]);

      return runInTransaction(async (tx) => {
        const target = await repo.findInOrg(tx, organizationId, memberId);
        if (!target) {
          throw AppError.notFound('Organization member not found');
        }

        if (input.branchId) {
          const branch = await repo.findBranchInOrg(tx, organizationId, input.branchId);
          if (!branch) {
            throw AppError.notFound('Branch not found in this organization');
          }
        }

        const demotingOwner =
          target.role === ROLES.ORGANIZATION_OWNER &&
          target.isActive &&
          ((input.role !== undefined && input.role !== ROLES.ORGANIZATION_OWNER) ||
            input.isActive === false);

        if (demotingOwner) {
          const ownerCount = await repo.countActiveOwners(tx, organizationId);
          if (ownerCount <= 1) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_STATE_TRANSITION,
              'Cannot remove or demote the last active organization owner',
            );
          }
        }

        const updated = await repo.update(tx, memberId, input);
        await auditRepo.write(tx, {
          organizationId,
          branchId: updated.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'membership.updated',
          resourceType: 'membership',
          resourceId: memberId,
          metadata: { changes: input },
          requestId: requestId ?? null,
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          userId: updated.userId,
          username: updated.user.username,
          email: updated.user.email,
          displayName: updated.user.displayName,
          branchId: updated.branchId,
          role: updated.role,
          isActive: updated.isActive,
          createdAt: updated.createdAt.toISOString(),
        };
      });
    },

    async deactivateMember(
      auth: AuthContext | undefined,
      organizationId: string,
      memberId: string,
      requestId?: string,
    ): Promise<void> {
      await this.updateMember(auth, organizationId, memberId, { isActive: false }, requestId);
    },
  };
}
