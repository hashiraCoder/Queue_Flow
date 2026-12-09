import type { AuthMeResponse, AuthSuccessResponse } from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { getEnv, resolveCookieOptions } from '../../config/env.js';
import { CSRF_COOKIE_NAME, GUEST_COOKIE_NAME, SESSION_COOKIE_NAME } from '../../middleware/auth.js';
import { sha256Hex, timingSafeEqualHex } from '../../shared/crypto.js';
import { AppError } from '../../shared/errors.js';
import { createAuthService, type AuthService } from './auth.service.js';

function setAuthCookies(
  res: Response,
  cookieName: string,
  token: string,
  csrfToken: string,
  expiresAt: Date,
) {
  const cookieOpts = resolveCookieOptions(getEnv());
  res.cookie(cookieName, token, {
    httpOnly: true,
    ...cookieOpts,
    expires: expiresAt,
    path: '/',
  });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    ...cookieOpts,
    expires: expiresAt,
    path: '/',
  });
}

function clearAuthCookies(res: Response) {
  const cookieOpts = resolveCookieOptions(getEnv());
  const opts = { httpOnly: true, ...cookieOpts, path: '/' };
  res.clearCookie(SESSION_COOKIE_NAME, opts);
  res.clearCookie(GUEST_COOKIE_NAME, opts);
  res.clearCookie(CSRF_COOKIE_NAME, { ...opts, httpOnly: false });
}

function getClientMeta(req: Request) {
  return {
    userAgent: req.header('user-agent')?.slice(0, 512) ?? null,
    ipAddress: req.ip ?? req.socket.remoteAddress ?? null,
  };
}

export function createAuthController(service: AuthService = createAuthService()) {
  return {
    async register(req: Request, res: Response): Promise<void> {
      const result = await service.registerLocal(req.body, getClientMeta(req));
      clearAuthCookies(res);
      setAuthCookies(
        res,
        SESSION_COOKIE_NAME,
        result.sessionToken,
        result.csrfToken,
        result.expiresAt,
      );
      const body: AuthSuccessResponse = {
        actorType: 'user',
        csrfToken: result.csrfToken,
        user: result.user,
        recoveryCodes: result.recoveryCodes,
      };
      res.status(201).json(body);
    },

    async login(req: Request, res: Response): Promise<void> {
      const existingSessionId = req.auth?.actorType === 'user' ? req.auth.sessionId : undefined;
      const result = await service.loginLocal(req.body, getClientMeta(req), existingSessionId);
      clearAuthCookies(res);
      setAuthCookies(
        res,
        SESSION_COOKIE_NAME,
        result.sessionToken,
        result.csrfToken,
        result.expiresAt,
      );
      const body: AuthSuccessResponse = {
        actorType: 'user',
        csrfToken: result.csrfToken,
        user: result.user,
      };
      res.status(200).json(body);
    },

    async google(req: Request, res: Response): Promise<void> {
      const result = await service.loginGoogleOidc(req.body.idToken, getClientMeta(req));
      clearAuthCookies(res);
      setAuthCookies(
        res,
        SESSION_COOKIE_NAME,
        result.sessionToken,
        result.csrfToken,
        result.expiresAt,
      );
      const body: AuthSuccessResponse = {
        actorType: 'user',
        csrfToken: result.csrfToken,
        user: result.user,
      };
      res.status(200).json(body);
    },

    async guest(req: Request, res: Response): Promise<void> {
      const result = await service.createGuestSession(req.body?.displayLabel);
      clearAuthCookies(res);
      setAuthCookies(res, GUEST_COOKIE_NAME, result.guestToken, result.csrfToken, result.expiresAt);
      const body: AuthSuccessResponse = {
        actorType: 'guest',
        csrfToken: result.csrfToken,
        guest: result.guest,
      };
      res.status(201).json(body);
    },

    me(req: Request, res: Response): void {
      const env = getEnv();
      const googleOidcEnabled = Boolean(env.GOOGLE_CLIENT_ID);

      if (!req.auth) {
        const unauth: AuthMeResponse = {
          authenticated: false,
          actorType: null,
          googleOidcEnabled,
          csrfToken: null,
          user: null,
          guest: null,
        };
        res.status(200).json(unauth);
        return;
      }

      const cookieCsrf = req.cookies?.[CSRF_COOKIE_NAME];
      const validCsrf =
        typeof cookieCsrf === 'string' &&
        timingSafeEqualHex(sha256Hex(cookieCsrf), req.auth.csrfTokenHash)
          ? cookieCsrf
          : null;

      const payload: AuthMeResponse = {
        authenticated: true,
        actorType: req.auth.actorType,
        googleOidcEnabled,
        csrfToken: validCsrf,
        user: req.auth.user
          ? {
              id: req.auth.user.id,
              username: req.auth.user.username,
              email: req.auth.user.email,
              displayName: req.auth.user.displayName,
              platformRole: req.auth.user.platformRole,
              memberships: req.auth.user.memberships,
            }
          : null,
        guest: req.auth.guest
          ? {
              id: req.auth.guest.id,
              displayLabel: req.auth.guest.displayLabel,
              expiresAt: req.auth.guest.expiresAt.toISOString(),
            }
          : null,
      };
      res.status(200).json(payload);
    },

    async rotate(req: Request, res: Response): Promise<void> {
      if (!req.auth || req.auth.actorType !== 'user' || !req.auth.user) {
        throw AppError.forbidden('Registered user session required for rotation');
      }
      const rotated = await service.rotateUserSession(
        req.auth.user.id,
        req.auth.sessionId,
        getClientMeta(req),
      );
      setAuthCookies(
        res,
        SESSION_COOKIE_NAME,
        rotated.sessionToken,
        rotated.csrfToken,
        rotated.expiresAt,
      );
      res.status(200).json({ rotated: true, csrfToken: rotated.csrfToken });
    },

    async logout(req: Request, res: Response): Promise<void> {
      if (req.auth) {
        await service.logout(req.auth.actorType, req.auth.sessionId);
      }
      clearAuthCookies(res);
      res.status(204).send();
    },

    async recovery(req: Request, res: Response): Promise<void> {
      const result = await service.recoverWithCode(req.body, getClientMeta(req));
      clearAuthCookies(res);
      setAuthCookies(
        res,
        SESSION_COOKIE_NAME,
        result.sessionToken,
        result.csrfToken,
        result.expiresAt,
      );
      const body: AuthSuccessResponse = {
        actorType: 'user',
        csrfToken: result.csrfToken,
        user: result.user,
      };
      res.status(200).json(body);
    },

    async adminRecovery(req: Request, res: Response): Promise<void> {
      if (!req.auth?.user) {
        throw AppError.unauthorized();
      }
      const result = await service.adminAssistedRecovery({
        actorPlatformRole: req.auth.user.platformRole,
        actorMemberships: req.auth.user.memberships,
        organizationId: req.body.organizationId,
        targetUserId: req.body.targetUserId,
        temporaryPassword: req.body.temporaryPassword,
      });
      res.status(200).json(result);
    },
  };
}
