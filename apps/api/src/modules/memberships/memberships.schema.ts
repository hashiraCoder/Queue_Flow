import { ROLES } from '@queueflow/shared-types';
import { z } from 'zod';

export const membershipOrgParamSchema = z.object({
  organizationId: z.string().uuid(),
});

export const membershipMemberParamSchema = z.object({
  organizationId: z.string().uuid(),
  memberId: z.string().uuid(),
});

export const updateMembershipSchema = z.object({
  role: z.enum([ROLES.ORGANIZATION_OWNER, ROLES.BRANCH_MANAGER, ROLES.COUNTER_OPERATOR]).optional(),
  branchId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});
