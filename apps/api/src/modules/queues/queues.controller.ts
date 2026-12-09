import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { createQueuesService } from './queues.service.js';

export function createQueuesController(service = createQueuesService()) {
  return {
    async create(req: Request, res: Response): Promise<void> {
      const queue = await service.createQueue(
        req.auth,
        String(req.params.serviceId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ queue });
    },

    async listByBranch(req: Request, res: Response): Promise<void> {
      const queues = await service.listBranchQueues(req.auth, String(req.params.branchId));
      res.status(200).json({ queues });
    },

    async getSnapshot(req: Request, res: Response): Promise<void> {
      const queue = await service.getQueueSnapshot(req.auth, String(req.params.queueId));
      res.status(200).json({ queue });
    },

    transition(action: 'open' | 'pause' | 'resume' | 'close') {
      return async (req: Request, res: Response): Promise<void> => {
        const queue = await service.transitionQueueStatus(
          req.auth,
          String(req.params.queueId),
          action,
          res.locals.requestId as string | undefined,
        );
        res.status(200).json({ queue });
      };
    },

    async join(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const idempotencyKey = req.header('idempotency-key');
      const result = await service.joinQueue({
        auth: req.auth,
        queueId: String(req.params.queueId),
        idempotencyKey,
        payload: req.body,
      });
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(result.statusCode).json(result.body);
    },
  };
}
