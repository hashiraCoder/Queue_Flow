import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  createServiceSchema,
  serviceBranchParamSchema,
  serviceParamSchema,
  updateServiceSchema,
  upsertIntakeFieldsSchema,
} from './services.schema.js';
import { createServicesService } from './services.service.js';

export function createServicesRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const service = createServicesService();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get(
    '/branches/:branchId/services',
    requireUserAuth,
    validateParams(serviceBranchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const services = await service.listBranchServices(req.auth, String(req.params.branchId));
      res.status(200).json({ services });
    },
  );

  router.post(
    '/branches/:branchId/services',
    requireUserAuth,
    requireCsrf,
    validateParams(serviceBranchParamSchema),
    validateBody(createServiceSchema),
    async (req: Request, res: Response): Promise<void> => {
      const created = await service.createService(
        req.auth,
        String(req.params.branchId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ service: created });
    },
  );

  router.post(
    '/branches/:branchId/services/apply-starter',
    requireUserAuth,
    requireCsrf,
    validateParams(serviceBranchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const services = await service.applyIndustryStarterServices(
        req.auth,
        String(req.params.branchId),
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ services });
    },
  );

  router.patch(
    '/services/:serviceId',
    requireUserAuth,
    requireCsrf,
    validateParams(serviceParamSchema),
    validateBody(updateServiceSchema),
    async (req: Request, res: Response): Promise<void> => {
      const updated = await service.updateService(
        req.auth,
        String(req.params.serviceId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ service: updated });
    },
  );

  router.put(
    '/services/:serviceId/intake-fields',
    requireUserAuth,
    requireCsrf,
    validateParams(serviceParamSchema),
    validateBody(upsertIntakeFieldsSchema),
    async (req: Request, res: Response): Promise<void> => {
      const intakeFields = await service.replaceIntakeFields(
        req.auth,
        String(req.params.serviceId),
        req.body.fields,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ intakeFields });
    },
  );

  router.delete(
    '/services/:serviceId',
    requireUserAuth,
    requireCsrf,
    validateParams(serviceParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      await service.deactivateService(
        req.auth,
        String(req.params.serviceId),
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  );

  return router;
}
