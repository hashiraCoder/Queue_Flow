import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  counterBranchParamSchema,
  counterParamSchema,
  createCounterSchema,
  updateCounterSchema,
  updateCounterStatusSchema,
} from './counters.schema.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import { createCountersService } from './counters.service.js';

export interface CountersRouterOptions {
  authResolver?: AuthContextResolver;
  onOutboxCommitted?: () => void;
  getEtaScheduler?: () => EtaScheduler | undefined;
}

export function createCountersRouter(options: CountersRouterOptions = {}): Router {
  const router = Router();
  const service = createCountersService(undefined, undefined, undefined, {
    onOutboxCommitted: options.onOutboxCommitted,
    getEtaScheduler: options.getEtaScheduler,
  });
  const { requireUserAuth } = createAuthenticateMiddleware(options.authResolver);

  router.get(
    '/branches/:branchId/counters',
    requireUserAuth,
    validateParams(counterBranchParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const counters = await service.listBranchCounters(req.auth, String(req.params.branchId));
      res.status(200).json({ counters });
    },
  );

  router.post(
    '/branches/:branchId/counters',
    requireUserAuth,
    requireCsrf,
    validateParams(counterBranchParamSchema),
    validateBody(createCounterSchema),
    async (req: Request, res: Response): Promise<void> => {
      const counter = await service.createCounter(
        req.auth,
        String(req.params.branchId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ counter });
    },
  );

  router.patch(
    '/counters/:counterId',
    requireUserAuth,
    requireCsrf,
    validateParams(counterParamSchema),
    validateBody(updateCounterSchema),
    async (req: Request, res: Response): Promise<void> => {
      const counter = await service.updateCounter(
        req.auth,
        String(req.params.counterId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ counter });
    },
  );

  router.patch(
    '/counters/:counterId/status',
    requireUserAuth,
    requireCsrf,
    validateParams(counterParamSchema),
    validateBody(updateCounterStatusSchema),
    async (req: Request, res: Response): Promise<void> => {
      const counter = await service.updateCounterStatus(
        req.auth,
        String(req.params.counterId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ counter });
    },
  );

  router.delete(
    '/counters/:counterId',
    requireUserAuth,
    requireCsrf,
    validateParams(counterParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      await service.deactivateCounter(
        req.auth,
        String(req.params.counterId),
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  );

  return router;
}
