import type { Role } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createAuthRepository() {
  return {
    findUserByUsernameOrEmail(db: DbClient, username: string | null, email: string | null) {
      return db.user.findFirst({
        where: {
          OR: [...(username ? [{ username }] : []), ...(email ? [{ email }] : [])],
        },
      });
    },

    findUserForLogin(db: DbClient, identifierLower: string) {
      return db.user.findFirst({
        where: {
          OR: [{ username: identifierLower }, { email: identifierLower }],
        },
        include: {
          identities: true,
          memberships: {
            where: { isActive: true },
            include: { organization: true },
          },
        },
      });
    },

    findUserWithMembershipsById(db: DbClient, userId: string) {
      return db.user.findUnique({
        where: { id: userId },
        include: {
          memberships: {
            where: { isActive: true },
            include: { organization: true },
          },
        },
      });
    },

    findIdentityByProviderSubject(db: DbClient, provider: string, subject: string) {
      return db.authIdentity.findUnique({
        where: { provider_subject: { provider, subject } },
        include: {
          user: {
            include: {
              memberships: {
                where: { isActive: true },
                include: { organization: true },
              },
            },
          },
        },
      });
    },

    createUser(
      db: DbClient,
      data: {
        username: string | null;
        email: string | null;
        displayName: string;
        platformRole?: Role;
      },
    ) {
      return db.user.create({
        data: {
          username: data.username,
          email: data.email,
          displayName: data.displayName,
          platformRole: data.platformRole ?? 'CUSTOMER',
        },
        include: {
          memberships: {
            where: { isActive: true },
            include: { organization: true },
          },
        },
      });
    },

    createIdentity(
      db: DbClient,
      data: {
        userId: string;
        provider: string;
        subject: string;
        passwordHash?: string | null;
        verifiedEmail?: string | null;
      },
    ) {
      return db.authIdentity.create({
        data: {
          userId: data.userId,
          provider: data.provider,
          subject: data.subject,
          passwordHash: data.passwordHash ?? null,
          verifiedEmail: data.verifiedEmail ?? null,
        },
      });
    },

    upsertLocalPasswordHash(db: DbClient, userId: string, passwordHash: string) {
      return db.authIdentity.upsert({
        where: {
          userId_provider: { userId, provider: 'local' },
        },
        update: { passwordHash },
        create: {
          userId,
          provider: 'local',
          subject: userId,
          passwordHash,
        },
      });
    },

    createRecoveryCodes(db: DbClient, userId: string, codeHashes: string[]) {
      return db.recoveryCode.createMany({
        data: codeHashes.map((codeHash) => ({
          userId,
          codeHash,
        })),
      });
    },

    invalidateUnusedRecoveryCodes(db: DbClient, userId: string, usedAt: Date) {
      return db.recoveryCode.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt },
      });
    },

    consumeRecoveryCode(db: DbClient, userId: string, codeHash: string, now: Date) {
      return db.recoveryCode.updateMany({
        where: {
          userId,
          codeHash,
          usedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        data: { usedAt: now },
      });
    },

    createSession(
      db: DbClient,
      data: {
        userId: string;
        tokenHash: string;
        csrfTokenHash: string;
        userAgent: string | null;
        ipHash: string | null;
        expiresAt: Date;
      },
    ) {
      return db.session.create({ data });
    },

    revokeSession(db: DbClient, sessionId: string, revokedAt: Date, replacedBySessionId?: string) {
      return db.session.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: {
          revokedAt,
          ...(replacedBySessionId ? { replacedBySessionId } : {}),
        },
      });
    },

    revokeAllUserSessions(db: DbClient, userId: string, revokedAt: Date) {
      return db.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt },
      });
    },

    createGuestSession(
      db: DbClient,
      data: {
        tokenHash: string;
        csrfTokenHash: string;
        displayLabel: string | null;
        expiresAt: Date;
      },
    ) {
      return db.guestSession.create({ data });
    },

    revokeGuestSession(db: DbClient, guestSessionId: string, revokedAt: Date) {
      return db.guestSession.updateMany({
        where: { id: guestSessionId, revokedAt: null },
        data: { revokedAt },
      });
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
