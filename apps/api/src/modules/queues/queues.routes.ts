import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { createRateLimitMiddleware, type RateLimitStore } from '../../middleware/rate-limit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { createQueuesController } from './queues.controller.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import { createQueuesService } from './queues.service.js';
import {
  createQueueSchema,
  joinQueueSchema,
  queueParamSchema,
  queueServiceParamSchema,
} from './queues.schema.js';
import { z } from 'zod';

const branchQueuesParamSchema = z.object({
  branchId: z.string().uuid(),
});

export interface QueuesRouterOptions {
  rateLimitStore?: RateLimitStore;
  authResolver?: AuthContextResolver;
  onOutboxCommitted?: () => void;
  getEtaScheduler?: () => EtaScheduler | undefined;
}

export function createQueuesRouter(options: QueuesRouterOptions = {}): Router {
  const router = Router();
  const service = createQueuesService(undefined, undefined, undefined, {
    onOutboxCommitted: options.onOutboxCommitted,
    getEtaScheduler: options.getEtaScheduler,
  });
  const controller = createQueuesController(service);
  const { attachAuthIfPresent, requireAnyAuth, requireUserAuth } = createAuthenticateMiddleware(
    options.authResolver,
  );

  const joinRateLimit = createRateLimitMiddleware({
    namespace: 'queue-join',
    maxRequests: 120,
    windowMs: 60_000,
    store: options.rateLimitStore,
  });

  router.get(
    '/branches/:branchId/queues',
    requireUserAuth,
    validateParams(branchQueuesParamSchema),
    controller.listByBranch,
  );

  router.post(
    '/services/:serviceId/queues',
    requireUserAuth,
    requireCsrf,
    validateParams(queueServiceParamSchema),
    validateBody(createQueueSchema),
    controller.create,
  );

  router.get(
    '/queues/:queueId',
    attachAuthIfPresent,
    validateParams(queueParamSchema),
    controller.getSnapshot,
  );

  router.post(
    '/queues/:queueId/open',
    requireUserAuth,
    requireCsrf,
    validateParams(queueParamSchema),
    controller.transition('open'),
  );
  router.post(
    '/queues/:queueId/pause',
    requireUserAuth,
    requireCsrf,
    validateParams(queueParamSchema),
    controller.transition('pause'),
  );
  router.post(
    '/queues/:queueId/resume',
    requireUserAuth,
    requireCsrf,
    validateParams(queueParamSchema),
    controller.transition('resume'),
  );
  router.post(
    '/queues/:queueId/close',
    requireUserAuth,
    requireCsrf,
    validateParams(queueParamSchema),
    controller.transition('close'),
  );

  router.post(
    '/queues/:queueId/join',
    joinRateLimit,
    requireAnyAuth,
    requireCsrf,
    validateParams(queueParamSchema),
    validateBody(joinQueueSchema),
    controller.join,
  );

  return router;
}
