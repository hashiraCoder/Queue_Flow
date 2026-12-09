import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { createRateLimitMiddleware, type RateLimitStore } from '../../middleware/rate-limit.js';
import { validateBody } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';
import {
  adminRecoverySchema,
  googleAuthSchema,
  guestSessionSchema,
  loginSchema,
  recoverySchema,
  registerSchema,
} from './auth.schema.js';
import { createAuthService, type GoogleIdTokenVerifier } from './auth.service.js';

export interface AuthRouterOptions {
  rateLimitStore?: RateLimitStore;
  googleVerifier?: GoogleIdTokenVerifier;
  authResolver?: AuthContextResolver;
}

export function createAuthRouter(options: AuthRouterOptions = {}): Router {
  const router = Router();
  const service = createAuthService(undefined, options.googleVerifier);
  const controller = createAuthController(service);
  const { attachAuthIfPresent, requireAnyAuth, requireUserAuth } = createAuthenticateMiddleware(
    options.authResolver,
  );

  const authRateLimit = createRateLimitMiddleware({
    namespace: 'auth',
    maxRequests: 20,
    windowMs: 15 * 60_000,
    store: options.rateLimitStore,
  });

  const recoveryRateLimit = createRateLimitMiddleware({
    namespace: 'auth-recovery',
    maxRequests: 10,
    windowMs: 15 * 60_000,
    store: options.rateLimitStore,
  });

  router.post('/register', authRateLimit, validateBody(registerSchema), controller.register);
  router.post(
    '/login',
    authRateLimit,
    attachAuthIfPresent,
    validateBody(loginSchema),
    controller.login,
  );
  router.post('/google', authRateLimit, validateBody(googleAuthSchema), controller.google);
  router.post('/guest', authRateLimit, validateBody(guestSessionSchema), controller.guest);
  router.get('/me', attachAuthIfPresent, controller.me);
  router.post('/rotate', requireUserAuth, requireCsrf, controller.rotate);
  router.post('/logout', requireAnyAuth, requireCsrf, controller.logout);
  router.post('/recovery', recoveryRateLimit, validateBody(recoverySchema), controller.recovery);
  router.post(
    '/admin-recovery',
    requireUserAuth,
    requireCsrf,
    validateBody(adminRecoverySchema),
    controller.adminRecovery,
  );

  return router;
}
