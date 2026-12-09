import { ERROR_CODES, type InvitationDto, type Role } from '@queueflow/shared-types';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import { generateOpaqueToken, sha256Hex } from '../../shared/crypto.js';
import { AppError } from '../../shared/errors.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import {
  createInvitationsRepository,
  type InvitationsRepository,
} from './invitations.repository.js';

export function createInvitationsService(
  repo: InvitationsRepository = createInvitationsRepository(),
  auditRepo = createAuditRepository(),
) {
  return {
    async listInvitations(organizationId: string): Promise<InvitationDto[]> {
      const rows = await runInTransaction((tx) => repo.listByOrganization(tx, organizationId));
      return rows.map((inv) => ({
        id: inv.id,
        organizationId: inv.organizationId,
        branchId: inv.branchId,
        role: inv.role,
        intendedUsername: inv.intendedUsername,
        intendedEmail: inv.intendedEmail,
        expiresAt: inv.expiresAt.toISOString(),
        acceptedAt: inv.acceptedAt?.toISOString() ?? null,
        revokedAt: inv.revokedAt?.toISOString() ?? null,
        createdAt: inv.createdAt.toISOString(),
      }));
    },

    async issueInvitation(input: {
      organizationId: string;
      invitedByUserId: string;
      role: Role;
      branchId?: string;
      intendedUsername?: string;
      intendedEmail?: string;
      expiresInHours: number;
      requestId?: string;
    }) {
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + input.expiresInHours * 3600_000);

      const invitation = await runInTransaction(async (tx) => {
        if (input.branchId) {
          const branch = await repo.findBranchInOrg(tx, input.organizationId, input.branchId);
          if (!branch) {
            throw AppError.notFound('Branch not found in this organization');
          }
        }

        const created = await repo.createInvitation(tx, {
          organizationId: input.organizationId,
          branchId: input.branchId ?? null,
          role: input.role,
          tokenHash,
          intendedUsername: input.intendedUsername ? input.intendedUsername.toLowerCase() : null,
          intendedEmail: input.intendedEmail ? input.intendedEmail.toLowerCase() : null,
          invitedByUserId: input.invitedByUserId,
          expiresAt,
        });

        await auditRepo.write(tx, {
          organizationId: input.organizationId,
          branchId: input.branchId ?? null,
          actorUserId: input.invitedByUserId,
          action: 'invitation.issued',
          resourceType: 'invitation',
          resourceId: created.id,
          metadata: { role: input.role, branchId: input.branchId ?? null },
          requestId: input.requestId ?? null,
        });

        return created;
      });

      return {
        id: invitation.id,
        organizationId: invitation.organizationId,
        role: invitation.role,
        branchId: invitation.branchId,
        intendedUsername: invitation.intendedUsername,
        intendedEmail: invitation.intendedEmail,
        expiresAt: invitation.expiresAt.toISOString(),
        inviteToken: rawToken,
      };
    },

    async acceptInvitation(input: {
      token: string;
      user: { id: string; username: string | null; email: string | null };
      requestId?: string;
    }) {
      const tokenHash = sha256Hex(input.token);
      const now = new Date();

      return runInTransaction(async (tx) => {
        const invitation = await repo.findInvitationByTokenHash(tx, tokenHash);
        if (!invitation || !invitation.organization.isActive) {
          throw new AppError({
            statusCode: 400,
            code: ERROR_CODES.INVITATION_INVALID,
            message: 'Invitation is invalid',
          });
        }
        if (invitation.revokedAt) {
          throw new AppError({
            statusCode: 400,
            code: ERROR_CODES.INVITATION_INVALID,
            message: 'Invitation has been revoked',
          });
        }
        if (invitation.acceptedAt) {
          throw new AppError({
            statusCode: 409,
            code: ERROR_CODES.INVITATION_INVALID,
            message: 'Invitation has already been accepted',
          });
        }
        if (invitation.expiresAt.getTime() <= now.getTime()) {
          throw new AppError({
            statusCode: 400,
            code: ERROR_CODES.INVITATION_INVALID,
            message: 'Invitation has expired',
          });
        }

        if (
          invitation.intendedUsername &&
          input.user.username?.toLowerCase() !== invitation.intendedUsername.toLowerCase()
        ) {
          throw AppError.forbidden('Invitation is bound to a different username');
        }
        if (
          invitation.intendedEmail &&
          input.user.email?.toLowerCase() !== invitation.intendedEmail.toLowerCase()
        ) {
          throw AppError.forbidden('Invitation is bound to a different email');
        }

        const claimed = await repo.markInvitationAccepted(tx, invitation.id, input.user.id, now);
        if (claimed.count !== 1) {
          throw new AppError({
            statusCode: 409,
            code: ERROR_CODES.INVITATION_INVALID,
            message: 'Invitation could not be claimed',
          });
        }

        const membership = await repo.upsertMembership(tx, {
          organizationId: invitation.organizationId,
          userId: input.user.id,
          branchId: invitation.branchId,
          role: invitation.role,
        });

        await auditRepo.write(tx, {
          organizationId: invitation.organizationId,
          branchId: invitation.branchId,
          actorUserId: input.user.id,
          action: 'invitation.accepted',
          resourceType: 'invitation',
          resourceId: invitation.id,
          metadata: { role: invitation.role, membershipId: membership.id },
          requestId: input.requestId ?? null,
        });

        return {
          membership: {
            id: membership.id,
            organizationId: membership.organizationId,
            organizationSlug: invitation.organization.slug,
            organizationName: invitation.organization.name,
            branchId: membership.branchId,
            role: membership.role,
          },
        };
      });
    },

    async revokeInvitation(
      organizationId: string,
      invitationId: string,
      actorUserId?: string,
      requestId?: string,
    ) {
      await runInTransaction(async (tx) => {
        const result = await repo.revokeInvitation(tx, organizationId, invitationId, new Date());
        if (result.count === 0) {
          throw AppError.notFound('Pending invitation not found');
        }
        await auditRepo.write(tx, {
          organizationId,
          actorUserId: actorUserId ?? null,
          action: 'invitation.revoked',
          resourceType: 'invitation',
          resourceId: invitationId,
          requestId: requestId ?? null,
        });
      });
    },
  };
}

export type InvitationsService = ReturnType<typeof createInvitationsService>;
