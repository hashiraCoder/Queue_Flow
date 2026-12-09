import type { Role } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createInvitationsRepository() {
  return {
    listByOrganization(db: DbClient, organizationId: string) {
      return db.invitation.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    },

    findBranchInOrg(db: DbClient, organizationId: string, branchId: string) {
      return db.branch.findFirst({
        where: { id: branchId, organizationId, isActive: true },
      });
    },

    createInvitation(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string | null;
        role: Role;
        tokenHash: string;
        intendedUsername: string | null;
        intendedEmail: string | null;
        invitedByUserId: string;
        expiresAt: Date;
      },
    ) {
      return db.invitation.create({ data });
    },

    findInvitationByTokenHash(db: DbClient, tokenHash: string) {
      return db.invitation.findUnique({
        where: { tokenHash },
        include: { organization: true },
      });
    },

    markInvitationAccepted(
      db: DbClient,
      invitationId: string,
      acceptedByUserId: string,
      now: Date,
    ) {
      return db.invitation.updateMany({
        where: {
          id: invitationId,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          acceptedAt: now,
          acceptedByUserId,
        },
      });
    },

    revokeInvitation(db: DbClient, organizationId: string, invitationId: string, now: Date) {
      return db.invitation.updateMany({
        where: {
          id: invitationId,
          organizationId,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    },

    upsertMembership(
      db: DbClient,
      data: {
        organizationId: string;
        userId: string;
        branchId: string | null;
        role: Role;
      },
    ) {
      return db.membership.upsert({
        where: {
          organizationId_userId: {
            organizationId: data.organizationId,
            userId: data.userId,
          },
        },
        update: {
          role: data.role,
          branchId: data.branchId,
          isActive: true,
        },
        create: {
          organizationId: data.organizationId,
          userId: data.userId,
          branchId: data.branchId,
          role: data.role,
          isActive: true,
        },
      });
    },
  };
}

export type InvitationsRepository = ReturnType<typeof createInvitationsRepository>;
