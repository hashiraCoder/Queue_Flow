import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  membershipMemberParamSchema,
  membershipOrgParamSchema,
  updateMembershipSchema,
} from './memberships.schema.js';
import { createMembershipsService } from './memberships.service.js';

export function createMembershipsRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const service = createMembershipsService();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get(
    '/organizations/:organizationId/members',
    requireUserAuth,
    validateParams(membershipOrgParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const members = await service.listMembers(req.auth, String(req.params.organizationId));
      res.status(200).json({ members });
    },
  );

  router.patch(
    '/organizations/:organizationId/members/:memberId',
    requireUserAuth,
    requireCsrf,
    validateParams(membershipMemberParamSchema),
    validateBody(updateMembershipSchema),
    async (req: Request, res: Response): Promise<void> => {
      const member = await service.updateMember(
        req.auth,
        String(req.params.organizationId),
        String(req.params.memberId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ member });
    },
  );

  router.delete(
    '/organizations/:organizationId/members/:memberId',
    requireUserAuth,
    requireCsrf,
    validateParams(membershipMemberParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      await service.deactivateMember(
        req.auth,
        String(req.params.organizationId),
        String(req.params.memberId),
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  );

  return router;
}
