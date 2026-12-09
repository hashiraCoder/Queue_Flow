import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { createOrganizationsController } from './organizations.controller.js';
import {
  createOrganizationSchema,
  organizationParamSchema,
  updateOrganizationSchema,
} from './organizations.schema.js';

export function createOrganizationsRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const controller = createOrganizationsController();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get('/', requireUserAuth, controller.list);
  router.post(
    '/',
    requireUserAuth,
    requireCsrf,
    validateBody(createOrganizationSchema),
    controller.create,
  );
  router.get(
    '/:organizationId',
    requireUserAuth,
    validateParams(organizationParamSchema),
    controller.getById,
  );
  router.patch(
    '/:organizationId',
    requireUserAuth,
    requireCsrf,
    validateParams(organizationParamSchema),
    validateBody(updateOrganizationSchema),
    controller.update,
  );
  router.delete(
    '/:organizationId',
    requireUserAuth,
    requireCsrf,
    validateParams(organizationParamSchema),
    controller.remove,
  );

  return router;
}
