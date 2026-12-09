import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  assignStaffCounterSchema,
  createStaffSchema,
  staffBranchParamSchema,
  staffParamSchema,
  updateStaffAvailabilitySchema,
  updateStaffSchema,
  upsertStaffSchedulesSchema,
} from './staff.schema.js';
import { createStaffService } from './staff.service.js';

export function createStaffRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const service = createStaffService();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get(
    '/branches/:branchId/staff',
    requireUserAuth,
    validateParams(staffBranchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const staff = await service.listBranchStaff(req.auth, String(req.params.branchId));
      res.status(200).json({ staff });
    },
  );

  router.post(
    '/branches/:branchId/staff',
    requireUserAuth,
    requireCsrf,
    validateParams(staffBranchParamSchema),
    validateBody(createStaffSchema),
    async (req: Request, res: Response): Promise<void> => {
      const profile = await service.createStaff(
        req.auth,
        String(req.params.branchId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ staff: profile });
    },
  );

  router.patch(
    '/staff/:staffId',
    requireUserAuth,
    requireCsrf,
    validateParams(staffParamSchema),
    validateBody(updateStaffSchema),
    async (req: Request, res: Response): Promise<void> => {
      const profile = await service.updateStaff(
        req.auth,
        String(req.params.staffId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ staff: profile });
    },
  );

  router.put(
    '/staff/:staffId/schedules',
    requireUserAuth,
    requireCsrf,
    validateParams(staffParamSchema),
    validateBody(upsertStaffSchedulesSchema),
    async (req: Request, res: Response): Promise<void> => {
      const schedules = await service.replaceSchedules(
        req.auth,
        String(req.params.staffId),
        req.body.schedules,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ schedules });
    },
  );

  router.patch(
    '/staff/:staffId/availability',
    requireUserAuth,
    requireCsrf,
    validateParams(staffParamSchema),
    validateBody(updateStaffAvailabilitySchema),
    async (req: Request, res: Response): Promise<void> => {
      const profile = await service.updateAvailability(
        req.auth,
        String(req.params.staffId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ staff: profile });
    },
  );

  router.post(
    '/staff/:staffId/assign-counter',
    requireUserAuth,
    requireCsrf,
    validateParams(staffParamSchema),
    validateBody(assignStaffCounterSchema),
    async (req: Request, res: Response): Promise<void> => {
      const profile = await service.assignCounter(
        req.auth,
        String(req.params.staffId),
        req.body.counterId,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ staff: profile });
    },
  );

  return router;
}
