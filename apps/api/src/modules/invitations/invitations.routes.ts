import { ROLES } from '@queueflow/shared-types';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  requireOrgRole,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { createRateLimitMiddleware, type RateLimitStore } from '../../middleware/rate-limit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { createInvitationsController } from './invitations.controller.js';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  orgParamSchema,
  revokeInvitationParamSchema,
} from './invitations.schema.js';

export interface InvitationsRouterOptions {
  rateLimitStore?: RateLimitStore;
  authResolver?: AuthContextResolver;
}

export function createInvitationsRouter(options: InvitationsRouterOptions = {}): Router {
  const router = Router();
  const controller = createInvitationsController();
  const { requireUserAuth } = createAuthenticateMiddleware(options.authResolver);

  const acceptRateLimit = createRateLimitMiddleware({
    namespace: 'invitations-accept',
    maxRequests: 15,
    windowMs: 15 * 60_000,
    store: options.rateLimitStore,
  });

  router.get(
    '/organizations/:organizationId/invitations',
    requireUserAuth,
    validateParams(orgParamSchema),
    requireOrgRole([ROLES.ORGANIZATION_OWNER]),
    controller.list,
  );

  router.post(
    '/organizations/:organizationId/invitations',
    requireUserAuth,
    requireCsrf,
    validateParams(orgParamSchema),
    requireOrgRole([ROLES.ORGANIZATION_OWNER]),
    validateBody(createInvitationSchema),
    controller.issue,
  );

  router.post(
    '/invitations/accept',
    acceptRateLimit,
    requireUserAuth,
    requireCsrf,
    validateBody(acceptInvitationSchema),
    controller.accept,
  );

  router.post(
    '/organizations/:organizationId/invitations/:invitationId/revoke',
    requireUserAuth,
    requireCsrf,
    validateParams(revokeInvitationParamSchema),
    requireOrgRole([ROLES.ORGANIZATION_OWNER]),
    controller.revoke,
  );

  return router;
}
