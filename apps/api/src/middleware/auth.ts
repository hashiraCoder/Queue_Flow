import { ERROR_CODES, ROLES, type MembershipSummaryDto, type Role } from '@queueflow/shared-types';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getEnv, isAllowedOrigin } from '../config/env.js';
import { getPrisma } from '../infrastructure/database/prisma.js';
import { sha256Hex, timingSafeEqualHex } from '../shared/crypto.js';
import { AppError } from '../shared/errors.js';

export const SESSION_COOKIE_NAME = 'qf_session';
export const GUEST_COOKIE_NAME = 'qf_guest';
export const CSRF_COOKIE_NAME = 'qf_csrf';

export interface AuthContext {
  actorType: 'user' | 'guest';
  sessionId: string;
  csrfTokenHash: string;
  user?: {
    id: string;
    username: string | null;
    email: string | null;
    displayName: string;
    platformRole: Role;
    isActive: boolean;
    memberships: MembershipSummaryDto[];
  };
  guest?: {
    id: string;
    displayLabel: string | null;
    expiresAt: Date;
  };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface SessionLookupResult {
  auth: AuthContext | null;
  failureCode?: typeof ERROR_CODES.SESSION_EXPIRED | typeof ERROR_CODES.SESSION_REVOKED;
}

export interface AuthContextResolver {
  resolveUserSession(tokenHash: string): Promise<SessionLookupResult>;
  resolveGuestSession(tokenHash: string): Promise<SessionLookupResult>;
}

export function createPrismaAuthContextResolver(): AuthContextResolver {
  return {
    async resolveUserSession(tokenHash: string): Promise<SessionLookupResult> {
      const prisma = getPrisma();
      const session = await prisma.session.findUnique({
        where: { tokenHash },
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

      if (!session) return { auth: null };
      if (session.revokedAt) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_REVOKED };
      }
      if (session.expiresAt.getTime() <= Date.now()) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_EXPIRED };
      }
      if (!session.user.isActive) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_REVOKED };
      }

      return {
        auth: {
          actorType: 'user',
          sessionId: session.id,
          csrfTokenHash: session.csrfTokenHash,
          user: {
            id: session.user.id,
            username: session.user.username,
            email: session.user.email,
            displayName: session.user.displayName,
            platformRole: session.user.platformRole,
            isActive: session.user.isActive,
            memberships: session.user.memberships
              .filter((m) => m.organization.isActive)
              .map((m) => ({
                id: m.id,
                organizationId: m.organizationId,
                organizationSlug: m.organization.slug,
                organizationName: m.organization.name,
                branchId: m.branchId,
                role: m.role,
              })),
          },
        },
      };
    },

    async resolveGuestSession(tokenHash: string): Promise<SessionLookupResult> {
      const prisma = getPrisma();
      const guest = await prisma.guestSession.findUnique({
        where: { tokenHash },
      });

      if (!guest) return { auth: null };
      if (guest.revokedAt) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_REVOKED };
      }
      if (guest.expiresAt.getTime() <= Date.now()) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_EXPIRED };
      }

      return {
        auth: {
          actorType: 'guest',
          sessionId: guest.id,
          csrfTokenHash: guest.csrfTokenHash,
          guest: {
            id: guest.id,
            displayLabel: guest.displayLabel,
            expiresAt: guest.expiresAt,
          },
        },
      };
    },
  };
}

export function createAuthenticateMiddleware(
  resolver: AuthContextResolver = createPrismaAuthContextResolver(),
): {
  attachAuthIfPresent: RequestHandler;
  requireAnyAuth: RequestHandler;
  requireUserAuth: RequestHandler;
} {
  async function resolveRequestAuth(req: Request): Promise<SessionLookupResult> {
    const userCookie = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof userCookie === 'string' && userCookie.length > 0) {
      return resolver.resolveUserSession(sha256Hex(userCookie));
    }

    const guestCookie = req.cookies?.[GUEST_COOKIE_NAME];
    if (typeof guestCookie === 'string' && guestCookie.length > 0) {
      return resolver.resolveGuestSession(sha256Hex(guestCookie));
    }

    return { auth: null };
  }

  const attachAuthIfPresent: RequestHandler = async (req, res, next) => {
    try {
      const result = await resolveRequestAuth(req);
      if (result.auth) {
        req.auth = result.auth;
      } else if (result.failureCode) {
        res.locals.authFailureCode = result.failureCode;
      }
      next();
    } catch (err) {
      next(err);
    }
  };

  const requireAnyAuth: RequestHandler = async (req, _res, next) => {
    try {
      const result = await resolveRequestAuth(req);
      if (!result.auth) {
        if (result.failureCode === ERROR_CODES.SESSION_REVOKED) {
          return next(
            new AppError({
              statusCode: 401,
              code: ERROR_CODES.SESSION_REVOKED,
              message: 'Session has been revoked',
            }),
          );
        }
        if (result.failureCode === ERROR_CODES.SESSION_EXPIRED) {
          return next(
            new AppError({
              statusCode: 401,
              code: ERROR_CODES.SESSION_EXPIRED,
              message: 'Session has expired',
            }),
          );
        }
        return next(AppError.unauthorized());
      }
      req.auth = result.auth;
      next();
    } catch (err) {
      next(err);
    }
  };

  const requireUserAuth: RequestHandler = async (req, res, next) => {
    await requireAnyAuth(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (!req.auth || req.auth.actorType !== 'user' || !req.auth.user) {
        return next(AppError.forbidden('Registered user account required'));
      }
      next();
    });
  };

  return { attachAuthIfPresent, requireAnyAuth, requireUserAuth };
}

const UNSAFE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (!UNSAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  if (!req.auth) {
    next(AppError.unauthorized());
    return;
  }

  const env = getEnv();
  const origin = req.header('origin');
  if (origin && !isAllowedOrigin(origin, env)) {
    next(
      new AppError({
        statusCode: 403,
        code: ERROR_CODES.CSRF_INVALID,
        message: 'Cross-origin request rejected',
      }),
    );
    return;
  }

  const presentedCsrf = req.header('x-csrf-token');
  if (
    typeof presentedCsrf !== 'string' ||
    presentedCsrf.length === 0 ||
    !timingSafeEqualHex(sha256Hex(presentedCsrf), req.auth.csrfTokenHash)
  ) {
    next(
      new AppError({
        statusCode: 403,
        code: ERROR_CODES.CSRF_INVALID,
        message: 'Missing or invalid CSRF token',
      }),
    );
    return;
  }

  next();
}

export function requirePlatformRole(...allowedRoles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.auth?.user;
    if (!user) {
      next(AppError.unauthorized());
      return;
    }
    if (!allowedRoles.includes(user.platformRole)) {
      next(AppError.forbidden());
      return;
    }
    next();
  };
}

export function requireOrgRole(
  allowedRoles: Role[],
  resolveOrgId: (req: Request) => string | undefined = (req) =>
    req.params.organizationId as string | undefined,
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.auth?.user;
    if (!user) {
      next(AppError.unauthorized());
      return;
    }

    if (user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) {
      next();
      return;
    }

    const organizationId = resolveOrgId(req);
    if (!organizationId) {
      next(AppError.badRequest('Organization scope is required'));
      return;
    }

    const membership = user.memberships.find((m) => m.organizationId === organizationId);
    if (!membership || !allowedRoles.includes(membership.role)) {
      next(AppError.forbidden('Insufficient organization permissions'));
      return;
    }

    next();
  };
}
