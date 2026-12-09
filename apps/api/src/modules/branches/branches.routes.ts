import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  branchParamSchema,
  createBranchSchema,
  createHolidaySchema,
  holidayParamSchema,
  orgBranchParamSchema,
  updateBranchSchema,
  upsertWeeklyHoursSchema,
} from './branches.schema.js';
import { createBranchesService } from './branches.service.js';

export function createBranchesRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const service = createBranchesService();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get(
    '/organizations/:organizationId/branches',
    requireUserAuth,
    validateParams(orgBranchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const branches = await service.listBranches(req.auth, String(req.params.organizationId));
      res.status(200).json({ branches });
    },
  );

  router.post(
    '/organizations/:organizationId/branches',
    requireUserAuth,
    requireCsrf,
    validateParams(orgBranchParamSchema),
    validateBody(createBranchSchema),
    async (req: Request, res: Response): Promise<void> => {
      const branch = await service.createBranch(
        req.auth,
        String(req.params.organizationId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ branch });
    },
  );

  router.get(
    '/branches/:branchId',
    requireUserAuth,
    validateParams(branchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const branch = await service.getBranch(req.auth, String(req.params.branchId));
      res.status(200).json({ branch });
    },
  );

  router.patch(
    '/branches/:branchId',
    requireUserAuth,
    requireCsrf,
    validateParams(branchParamSchema),
    validateBody(updateBranchSchema),
    async (req: Request, res: Response): Promise<void> => {
      const branch = await service.updateBranch(
        req.auth,
        String(req.params.branchId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ branch });
    },
  );

  router.delete(
    '/branches/:branchId',
    requireUserAuth,
    requireCsrf,
    validateParams(branchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      await service.deactivateBranch(
        req.auth,
        String(req.params.branchId),
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  );

  router.get(
    '/branches/:branchId/hours',
    requireUserAuth,
    validateParams(branchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const hours = await service.getWeeklyHours(req.auth, String(req.params.branchId));
      res.status(200).json({ hours });
    },
  );

  router.put(
    '/branches/:branchId/hours',
    requireUserAuth,
    requireCsrf,
    validateParams(branchParamSchema),
    validateBody(upsertWeeklyHoursSchema),
    async (req: Request, res: Response): Promise<void> => {
      const hours = await service.upsertWeeklyHours(
        req.auth,
        String(req.params.branchId),
        req.body.days,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ hours });
    },
  );

  router.get(
    '/branches/:branchId/holidays',
    requireUserAuth,
    validateParams(branchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const holidays = await service.listHolidays(req.auth, String(req.params.branchId));
      res.status(200).json({ holidays });
    },
  );

  router.post(
    '/branches/:branchId/holidays',
    requireUserAuth,
    requireCsrf,
    validateParams(branchParamSchema),
    validateBody(createHolidaySchema),
    async (req: Request, res: Response): Promise<void> => {
      const holiday = await service.upsertHoliday(
        req.auth,
        String(req.params.branchId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ holiday });
    },
  );

  router.delete(
    '/branches/:branchId/holidays/:holidayId',
    requireUserAuth,
    requireCsrf,
    validateParams(holidayParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      await service.deleteHoliday(
        req.auth,
        String(req.params.branchId),
        String(req.params.holidayId),
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  );

  return router;
}
