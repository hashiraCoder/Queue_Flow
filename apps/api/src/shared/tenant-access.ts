import { ROLES, type Role } from '@queueflow/shared-types';
import type { AuthContext } from '../middleware/auth.js';
import { AppError } from './errors.js';

export function assertOrgMembership(auth: AuthContext | undefined, organizationId: string) {
  if (!auth?.user) {
    throw AppError.unauthorized();
  }

  if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) {
    return {
      isSuperAdmin: true as const,
      role: ROLES.PLATFORM_SUPER_ADMIN,
      branchId: null as string | null,
    };
  }

  const membership = auth.user.memberships.find((m) => m.organizationId === organizationId);
  if (!membership) {
    throw AppError.forbidden('You do not have access to this organization');
  }

  return {
    isSuperAdmin: false as const,
    role: membership.role,
    branchId: membership.branchId,
  };
}

export function assertOrgRoles(
  auth: AuthContext | undefined,
  organizationId: string,
  allowedRoles: Role[],
) {
  const access = assertOrgMembership(auth, organizationId);
  if (!access.isSuperAdmin && !allowedRoles.includes(access.role)) {
    throw AppError.forbidden('Insufficient organization permissions');
  }
  return access;
}

/**
 * Enforces both cross-tenant isolation (404 when caller belongs to a different organization
 * so resource existence is never leaked) and intra-org role/branch permissions (403).
 */
export function assertBranchResourceAccess(
  auth: AuthContext | undefined,
  resourceOrgId: string,
  resourceBranchId: string,
  allowedRoles: Role[],
) {
  if (!auth?.user) {
    throw AppError.unauthorized();
  }

  if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) {
    return { isSuperAdmin: true as const, role: ROLES.PLATFORM_SUPER_ADMIN, branchId: null };
  }

  const membership = auth.user.memberships.find((m) => m.organizationId === resourceOrgId);
  if (!membership) {
    throw AppError.notFound('Resource not found');
  }

  if (!allowedRoles.includes(membership.role)) {
    throw AppError.forbidden('Insufficient permissions for this resource');
  }

  if (membership.branchId && membership.branchId !== resourceBranchId) {
    throw AppError.forbidden('Your membership is scoped to a different branch');
  }

  return {
    isSuperAdmin: false as const,
    role: membership.role,
    branchId: membership.branchId,
  };
}

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
