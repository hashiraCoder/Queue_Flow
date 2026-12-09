import type { HealthLiveResponse, HealthReadyResponse } from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { checkDatabaseReadiness } from '../../infrastructure/database/prisma.js';

export interface HealthDependencies {
  checkDbReady: () => Promise<boolean>;
}

export function createHealthController(
  deps: HealthDependencies = { checkDbReady: checkDatabaseReadiness },
) {
  return {
    live(_req: Request, res: Response): void {
      const payload: HealthLiveResponse = {
        status: 'ok',
        service: 'queueflow-api',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      };
      res.status(200).json(payload);
    },

    async ready(_req: Request, res: Response): Promise<void> {
      const dbUp = await deps.checkDbReady();
      const payload: HealthReadyResponse = {
        status: dbUp ? 'ready' : 'degraded',
        database: dbUp ? 'up' : 'down',
        timestamp: new Date().toISOString(),
      };
      res.status(dbUp ? 200 : 503).json(payload);
    },
  };
}
