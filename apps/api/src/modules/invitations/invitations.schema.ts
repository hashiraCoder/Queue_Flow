import { ROLES } from '@queueflow/shared-types';
import { z } from 'zod';
import { openApiRegistry } from '../../shared/openapi.js';

export const createInvitationSchema = openApiRegistry.register(
  'CreateInvitationRequest',
  z.object({
    role: z.enum([ROLES.ORGANIZATION_OWNER, ROLES.BRANCH_MANAGER, ROLES.COUNTER_OPERATOR]),
    branchId: z.string().uuid().optional(),
    intendedUsername: z.string().trim().min(3).max(64).optional(),
    intendedEmail: z.string().trim().email().max(320).optional(),
    expiresInHours: z.coerce.number().int().min(1).max(168).default(48),
  }),
);

export const acceptInvitationSchema = openApiRegistry.register(
  'AcceptInvitationRequest',
  z.object({
    token: z.string().trim().min(16).max(256),
  }),
);

export const orgParamSchema = z.object({
  organizationId: z.string().uuid(),
});

export const revokeInvitationParamSchema = z.object({
  organizationId: z.string().uuid(),
  invitationId: z.string().uuid(),
});
