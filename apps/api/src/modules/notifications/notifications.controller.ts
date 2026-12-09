import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import type { SubscribePushInput, UnsubscribePushInput } from './notifications.schema.js';
import { createNotificationsService } from './notifications.service.js';

export function createNotificationsController(service = createNotificationsService()) {
  return {
    getVapidKey(_req: Request, res: Response): void {
      res.status(200).json(service.getVapidConfig());
    },

    async listMine(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const subscriptions = await service.listMySubscriptions(req.auth);
      res.status(200).json({ subscriptions });
    },

    async subscribe(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const subscription = await service.subscribe({
        auth: req.auth,
        input: req.body as SubscribePushInput,
        userAgent: req.header('user-agent') ?? null,
      });
      res.status(201).json({ subscription });
    },

    async unsubscribe(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const body = req.body as UnsubscribePushInput;
      const result = await service.unsubscribe({
        auth: req.auth,
        endpoint: body.endpoint,
      });
      res.status(200).json(result);
    },
  };
}
