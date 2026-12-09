import { Router } from 'express';
import { createHealthController, type HealthDependencies } from './health.controller.js';
import './health.schema.js';

export function createHealthRouter(deps?: HealthDependencies): Router {
  const router = Router();
  const controller = createHealthController(deps);

  router.get('/live', controller.live);
  router.get('/ready', controller.ready);

  return router;
}
