import {
  ERROR_CODES,
  ROLES,
  type MembershipSummaryDto,
  type Role,
  type UserProfileDto,
} from '@queueflow/shared-types';
import { OAuth2Client } from 'google-auth-library';
import { getEnv } from '../../config/env.js';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import {
  generateOpaqueToken,
  generateRecoveryCodes,
  hashPassword,
  normalizeRecoveryCode,
  sha256Hex,
  verifyPassword,
} from '../../shared/crypto.js';
import { AppError } from '../../shared/errors.js';
import { createAuthRepository, type AuthRepository } from './auth.repository.js';

export interface GoogleTokenPayload {
  sub: string;
  iss: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
}

export interface GoogleIdTokenVerifier {
  verify(idToken: string, audience: string): Promise<GoogleTokenPayload>;
}

const VALID_GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

export function createGoogleIdTokenVerifier(): GoogleIdTokenVerifier {
  const client = new OAuth2Client();
  return {
    async verify(idToken: string, audience: string): Promise<GoogleTokenPayload> {
      const ticket = await client.verifyIdToken({ idToken, audience });
      const payload = ticket.getPayload();
      if (!payload || !payload.sub || !payload.iss || !VALID_GOOGLE_ISSUERS.has(payload.iss)) {
        throw AppError.unauthorized('Invalid Google ID token');
      }
      return {
        sub: payload.sub,
        iss: payload.iss,
        email: payload.email,
        emailVerified: payload.email_verified,
        name: payload.name,
      };
    },
  };
}

// Pre-computed dummy Argon2id hash shape check fallback to mitigate timing differences on unknown users
const DUMMY_PASSWORD_HASH_PROMISE = hashPassword('queueflow-timing-mitigation-dummy-secret');

function toUserProfileDto(user: {
  id: string;
  username: string | null;
  email: string | null;
  displayName: string;
  platformRole: Role;
  memberships: Array<{
    id: string;
    organizationId: string;
    branchId: string | null;
    role: Role;
    isActive: boolean;
    organization: { slug: string; name: string; isActive: boolean };
  }>;
}): UserProfileDto {
  const memberships: MembershipSummaryDto[] = user.memberships
    .filter((m) => m.isActive && m.organization.isActive)
    .map((m) => ({
      id: m.id,
      organizationId: m.organizationId,
      organizationSlug: m.organization.slug,
      organizationName: m.organization.name,
      branchId: m.branchId,
      role: m.role,
    }));

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    platformRole: user.platformRole,
    memberships,
  };
}

export interface SessionClientMeta {
  userAgent: string | null;
  ipAddress: string | null;
}

export function createAuthService(
  repo: AuthRepository = createAuthRepository(),
  googleVerifier: GoogleIdTokenVerifier = createGoogleIdTokenVerifier(),
) {
  function buildSessionTokens() {
    const rawSessionToken = generateOpaqueToken(32);
    const rawCsrfToken = generateOpaqueToken(32);
    return {
      rawSessionToken,
      rawCsrfToken,
      tokenHash: sha256Hex(rawSessionToken),
      csrfTokenHash: sha256Hex(rawCsrfToken),
    };
  }

  return {
    async registerLocal(
      input: {
        username: string;
        password: string;
        displayName: string;
        email?: string;
      },
      meta: SessionClientMeta,
    ) {
      const env = getEnv();
      const usernameLower = input.username.toLowerCase();
      const emailLower = input.email ? input.email.toLowerCase() : null;
      const passwordHash = await hashPassword(input.password);
      const recoveryCodes = generateRecoveryCodes(8);
      const recoveryHashes = recoveryCodes.map((c) => sha256Hex(normalizeRecoveryCode(c)));
      const tokens = buildSessionTokens();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600_000);

      const user = await runInTransaction(async (tx) => {
        const existing = await repo.findUserByUsernameOrEmail(tx, usernameLower, emailLower);
        if (existing) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_ACCOUNT_EXISTS,
            'An account with this username or email already exists',
          );
        }

        const created = await repo.createUser(tx, {
          username: usernameLower,
          email: emailLower,
          displayName: input.displayName,
          platformRole: ROLES.CUSTOMER,
        });

        await repo.createIdentity(tx, {
          userId: created.id,
          provider: 'local',
          subject: created.id,
          passwordHash,
          verifiedEmail: null,
        });

        await repo.createRecoveryCodes(tx, created.id, recoveryHashes);

        await repo.createSession(tx, {
          userId: created.id,
          tokenHash: tokens.tokenHash,
          csrfTokenHash: tokens.csrfTokenHash,
          userAgent: meta.userAgent,
          ipHash: meta.ipAddress ? sha256Hex(meta.ipAddress) : null,
          expiresAt,
        });

        return created;
      });

      return {
        user: toUserProfileDto(user),
        sessionToken: tokens.rawSessionToken,
        csrfToken: tokens.rawCsrfToken,
        expiresAt,
        recoveryCodes,
      };
    },

    async loginLocal(
      input: { identifier: string; password: string },
      meta: SessionClientMeta,
      existingSessionId?: string,
    ) {
      const env = getEnv();
      const identifierLower = input.identifier.toLowerCase();
      const tokens = buildSessionTokens();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600_000);

      const userRecord = await runInTransaction(async (tx) =>
        repo.findUserForLogin(tx, identifierLower),
      );
      const localIdentity = userRecord?.identities.find((i) => i.provider === 'local');

      if (!userRecord || !userRecord.isActive || !localIdentity?.passwordHash) {
        const dummyHash = await DUMMY_PASSWORD_HASH_PROMISE;
        await verifyPassword(dummyHash, input.password);
        throw new AppError({
          statusCode: 401,
          code: ERROR_CODES.INVALID_CREDENTIALS,
          message: 'Invalid username/email or password',
        });
      }

      const valid = await verifyPassword(localIdentity.passwordHash, input.password);
      if (!valid) {
        throw new AppError({
          statusCode: 401,
          code: ERROR_CODES.INVALID_CREDENTIALS,
          message: 'Invalid username/email or password',
        });
      }

      await runInTransaction(async (tx) => {
        const newSession = await repo.createSession(tx, {
          userId: userRecord.id,
          tokenHash: tokens.tokenHash,
          csrfTokenHash: tokens.csrfTokenHash,
          userAgent: meta.userAgent,
          ipHash: meta.ipAddress ? sha256Hex(meta.ipAddress) : null,
          expiresAt,
        });

        if (existingSessionId) {
          await repo.revokeSession(tx, existingSessionId, new Date(), newSession.id);
        }
      });

      return {
        user: toUserProfileDto(userRecord),
        sessionToken: tokens.rawSessionToken,
        csrfToken: tokens.rawCsrfToken,
        expiresAt,
      };
    },

    async loginGoogleOidc(idToken: string, meta: SessionClientMeta) {
      const env = getEnv();
      if (!env.GOOGLE_CLIENT_ID) {
        throw new AppError({
          statusCode: 503,
          code: ERROR_CODES.GOOGLE_OIDC_DISABLED,
          message: 'Google sign-in is not configured on this server',
        });
      }

      let payload: GoogleTokenPayload;
      try {
        payload = await googleVerifier.verify(idToken, env.GOOGLE_CLIENT_ID);
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw AppError.unauthorized('Google ID token verification failed');
      }

      if (!payload.sub || !VALID_GOOGLE_ISSUERS.has(payload.iss)) {
        throw AppError.unauthorized('Invalid Google ID token claims');
      }

      const tokens = buildSessionTokens();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600_000);

      const userRecord = await runInTransaction(async (tx) => {
        // Bind strictly by (provider, subject). Never auto-link accounts by email.
        const existingIdentity = await repo.findIdentityByProviderSubject(
          tx,
          'google',
          payload.sub,
        );

        let user = existingIdentity?.user;
        if (!user) {
          const emailCandidate = payload.email ? payload.email.toLowerCase() : null;
          const emailInUse = emailCandidate
            ? await repo.findUserByUsernameOrEmail(tx, null, emailCandidate)
            : null;

          user = await repo.createUser(tx, {
            username: null,
            email: emailInUse ? null : emailCandidate,
            displayName: payload.name?.trim() || 'Google User',
            platformRole: ROLES.CUSTOMER,
          });

          await repo.createIdentity(tx, {
            userId: user.id,
            provider: 'google',
            subject: payload.sub,
            verifiedEmail: emailCandidate,
          });
        } else if (!user.isActive) {
          throw AppError.unauthorized('Account is inactive');
        }

        await repo.createSession(tx, {
          userId: user.id,
          tokenHash: tokens.tokenHash,
          csrfTokenHash: tokens.csrfTokenHash,
          userAgent: meta.userAgent,
          ipHash: meta.ipAddress ? sha256Hex(meta.ipAddress) : null,
          expiresAt,
        });

        return user;
      });

      return {
        user: toUserProfileDto(userRecord),
        sessionToken: tokens.rawSessionToken,
        csrfToken: tokens.rawCsrfToken,
        expiresAt,
      };
    },

    async createGuestSession(displayLabel?: string) {
      const env = getEnv();
      const tokens = buildSessionTokens();
      const expiresAt = new Date(Date.now() + env.GUEST_SESSION_TTL_HOURS * 3600_000);

      const guest = await runInTransaction((tx) =>
        repo.createGuestSession(tx, {
          tokenHash: tokens.tokenHash,
          csrfTokenHash: tokens.csrfTokenHash,
          displayLabel: displayLabel ?? null,
          expiresAt,
        }),
      );

      return {
        guest: {
          id: guest.id,
          displayLabel: guest.displayLabel,
          expiresAt: guest.expiresAt.toISOString(),
        },
        guestToken: tokens.rawSessionToken,
        csrfToken: tokens.rawCsrfToken,
        expiresAt,
      };
    },

    async rotateUserSession(userId: string, currentSessionId: string, meta: SessionClientMeta) {
      const env = getEnv();
      const tokens = buildSessionTokens();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600_000);

      await runInTransaction(async (tx) => {
        const next = await repo.createSession(tx, {
          userId,
          tokenHash: tokens.tokenHash,
          csrfTokenHash: tokens.csrfTokenHash,
          userAgent: meta.userAgent,
          ipHash: meta.ipAddress ? sha256Hex(meta.ipAddress) : null,
          expiresAt,
        });
        await repo.revokeSession(tx, currentSessionId, new Date(), next.id);
      });

      return {
        sessionToken: tokens.rawSessionToken,
        csrfToken: tokens.rawCsrfToken,
        expiresAt,
      };
    },

    async logout(actorType: 'user' | 'guest', sessionId: string) {
      const now = new Date();
      await runInTransaction(async (tx) => {
        if (actorType === 'user') {
          await repo.revokeSession(tx, sessionId, now);
        } else {
          await repo.revokeGuestSession(tx, sessionId, now);
        }
      });
    },

    async recoverWithCode(
      input: { identifier: string; recoveryCode: string; newPassword: string },
      meta: SessionClientMeta,
    ) {
      const env = getEnv();
      const identifierLower = input.identifier.toLowerCase();
      const codeHash = sha256Hex(normalizeRecoveryCode(input.recoveryCode));
      const newPasswordHash = await hashPassword(input.newPassword);
      const tokens = buildSessionTokens();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600_000);
      const now = new Date();

      const userRecord = await runInTransaction(async (tx) => {
        const user = await repo.findUserForLogin(tx, identifierLower);
        if (!user || !user.isActive) {
          throw new AppError({
            statusCode: 400,
            code: ERROR_CODES.RECOVERY_CODE_INVALID,
            message: 'Invalid account identifier or recovery code',
          });
        }

        const consumed = await repo.consumeRecoveryCode(tx, user.id, codeHash, now);
        if (consumed.count !== 1) {
          throw new AppError({
            statusCode: 400,
            code: ERROR_CODES.RECOVERY_CODE_INVALID,
            message: 'Invalid or already used recovery code',
          });
        }

        await repo.upsertLocalPasswordHash(tx, user.id, newPasswordHash);
        await repo.revokeAllUserSessions(tx, user.id, now);
        await repo.createSession(tx, {
          userId: user.id,
          tokenHash: tokens.tokenHash,
          csrfTokenHash: tokens.csrfTokenHash,
          userAgent: meta.userAgent,
          ipHash: meta.ipAddress ? sha256Hex(meta.ipAddress) : null,
          expiresAt,
        });

        return user;
      });

      return {
        user: toUserProfileDto(userRecord),
        sessionToken: tokens.rawSessionToken,
        csrfToken: tokens.rawCsrfToken,
        expiresAt,
      };
    },

    async adminAssistedRecovery(input: {
      actorPlatformRole: Role;
      actorMemberships: MembershipSummaryDto[];
      organizationId: string;
      targetUserId: string;
      temporaryPassword: string;
    }) {
      const isSuperAdmin = input.actorPlatformRole === ROLES.PLATFORM_SUPER_ADMIN;
      const isOrgOwner = input.actorMemberships.some(
        (m) => m.organizationId === input.organizationId && m.role === ROLES.ORGANIZATION_OWNER,
      );

      if (!isSuperAdmin && !isOrgOwner) {
        throw AppError.forbidden('Only organization owners or super admins may reset staff access');
      }

      const newHash = await hashPassword(input.temporaryPassword);
      const newCodes = generateRecoveryCodes(8);
      const newCodeHashes = newCodes.map((c) => sha256Hex(normalizeRecoveryCode(c)));
      const now = new Date();

      await runInTransaction(async (tx) => {
        const target = await repo.findUserWithMembershipsById(tx, input.targetUserId);
        if (!target || !target.isActive) {
          throw AppError.notFound('Target user not found');
        }

        const belongsToOrg = target.memberships.some(
          (m) => m.organizationId === input.organizationId && m.isActive,
        );
        if (!belongsToOrg) {
          throw AppError.notFound('Target user does not belong to this organization');
        }

        await repo.upsertLocalPasswordHash(tx, target.id, newHash);
        await repo.revokeAllUserSessions(tx, target.id, now);
        await repo.invalidateUnusedRecoveryCodes(tx, target.id, now);
        await repo.createRecoveryCodes(tx, target.id, newCodeHashes);
      });

      return {
        reset: true,
        targetUserId: input.targetUserId,
        recoveryCodes: newCodes,
      };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
