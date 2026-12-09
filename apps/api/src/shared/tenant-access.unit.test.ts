import { ROLES } from '@queueflow/shared-types';
import { describe, expect, it } from 'vitest';
import type { AuthContext } from '../middleware/auth.js';
import { AppError } from './errors.js';
import {
  assertBranchResourceAccess,
  assertOrgRoles,
  isValidIanaTimezone,
} from './tenant-access.js';

describe('tenant-access helpers', () => {
  const orgA = '11111111-1111-4111-8111-111111111111';
  const orgB = '22222222-2222-4222-8222-222222222222';
  const branch1 = '33333333-3333-4333-8333-333333333333';
  const branch2 = '44444444-4444-4444-8444-444444444444';

  const branchManagerAuth: AuthContext = {
    actorType: 'user',
    sessionId: 'sess-1',
    csrfTokenHash: 'hash-1',
    user: {
      id: 'user-1',
      username: 'manager1',
      email: null,
      displayName: 'Branch 1 Manager',
      platformRole: ROLES.CUSTOMER,
      isActive: true,
      memberships: [
        {
          id: 'mem-1',
          organizationId: orgA,
          organizationSlug: 'org-a',
          organizationName: 'Org A',
          branchId: branch1,
          role: ROLES.BRANCH_MANAGER,
        },
      ],
    },
  };

  it('rejects cross-tenant resource access with 404 to prevent IDOR enumeration', () => {
    try {
      assertBranchResourceAccess(branchManagerAuth, orgB, branch2, [ROLES.BRANCH_MANAGER]);
      expect.unreachable('Expected AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(404);
    }
  });

  it('rejects intra-org access to a different branch with 403', () => {
    try {
      assertBranchResourceAccess(branchManagerAuth, orgA, branch2, [ROLES.BRANCH_MANAGER]);
      expect.unreachable('Expected AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(403);
    }
  });

  it('allows access to matching organization and branch when role matches', () => {
    const access = assertBranchResourceAccess(branchManagerAuth, orgA, branch1, [
      ROLES.ORGANIZATION_OWNER,
      ROLES.BRANCH_MANAGER,
    ]);
    expect(access.role).toBe(ROLES.BRANCH_MANAGER);
  });

  it('enforces organization roles cleanly', () => {
    expect(() => assertOrgRoles(branchManagerAuth, orgA, [ROLES.ORGANIZATION_OWNER])).toThrow(
      /Insufficient/,
    );
    expect(() => assertOrgRoles(branchManagerAuth, orgB, [ROLES.BRANCH_MANAGER])).toThrow(
      /do not have access/,
    );
  });

  it('validates IANA timezones accurately', () => {
    expect(isValidIanaTimezone('UTC')).toBe(true);
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('Invalid/Not_A_Zone')).toBe(false);
  });
});
