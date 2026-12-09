import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createAnalyticsController } from './analytics.controller.js';
import {
  analyticsFilterQuerySchema,
  counterUtilizationQuerySchema,
  recomputeDailyBodySchema,
} from './analytics.schema.js';

export function createAnalyticsRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const controller = createAnalyticsController();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get(
    '/overview',
    requireUserAuth,
    validateQuery(analyticsFilterQuerySchema),
    controller.overview,
  );

  router.get(
    '/waiting-times',
    requireUserAuth,
    validateQuery(analyticsFilterQuerySchema),
    controller.waitingTimes,
  );

  router.get(
    '/peak-hours',
    requireUserAuth,
    validateQuery(analyticsFilterQuerySchema),
    controller.peakHours,
  );

  router.get(
    '/counter-utilization',
    requireUserAuth,
    validateQuery(counterUtilizationQuerySchema),
    controller.counterUtilization,
  );

  router.post(
    '/recompute-daily',
    requireUserAuth,
    requireCsrf,
    validateBody(recomputeDailyBodySchema),
    controller.recomputeDaily,
  );

  return router;
}
