import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { createNotificationsController } from './notifications.controller.js';
import { subscribePushSchema, unsubscribePushSchema } from './notifications.schema.js';

export function createNotificationsRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const controller = createNotificationsController();
  const { requireAnyAuth } = createAuthenticateMiddleware(authResolver);

  router.get('/vapid-key', controller.getVapidKey);
  router.get('/subscriptions', requireAnyAuth, controller.listMine);
  router.post(
    '/subscribe',
    requireAnyAuth,
    requireCsrf,
    validateBody(subscribePushSchema),
    controller.subscribe,
  );
  router.post(
    '/unsubscribe',
    requireAnyAuth,
    requireCsrf,
    validateBody(unsubscribePushSchema),
    controller.unsubscribe,
  );

  return router;
}
