import type { TICKET_STATUS } from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { createTicketsService } from './tickets.service.js';

export function createTicketsController(service = createTicketsService()) {
  return {
    async callNext(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const result = await service.callNext({
        auth: req.auth,
        counterId: String(req.params.counterId),
        queueId: req.body?.queueId,
        idempotencyKey: req.header('idempotency-key'),
        requestId: res.locals.requestId as string | undefined,
      });
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(result.statusCode).json(result.body);
    },

    async listMine(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const tickets = await service.listMyTickets(req.auth);
      res.status(200).json({ tickets });
    },

    async getCounterWorkspace(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const workspace = await service.getCounterWorkspace(req.auth, String(req.params.counterId));
      res.status(200).json(workspace);
    },

    async getSnapshot(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const ticket = await service.getTicketSnapshot(req.auth, String(req.params.ticketId));
      res.status(200).json({ ticket });
    },

    async getEvents(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const events = await service.getTicketEvents(req.auth, String(req.params.ticketId));
      res.status(200).json({ events });
    },

    async recall(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const result = await service.recallTicket({
        auth: req.auth,
        ticketId: String(req.params.ticketId),
        expectedVersion: req.body?.expectedVersion,
        idempotencyKey: req.header('idempotency-key'),
        requestId: res.locals.requestId as string | undefined,
      });
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(result.statusCode).json(result.body);
    },

    async transfer(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const result = await service.transferTicket({
        auth: req.auth,
        ticketId: String(req.params.ticketId),
        targetQueueId: req.body.targetQueueId,
        targetStaffId: req.body.targetStaffId ?? null,
        reason: req.body.reason,
        expectedVersion: req.body.expectedVersion,
        idempotencyKey: req.header('idempotency-key'),
        requestId: res.locals.requestId as string | undefined,
      });
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(result.statusCode).json(result.body);
    },

    async submitFeedback(req: Request, res: Response): Promise<void> {
      if (!req.auth) throw AppError.unauthorized();
      const ticket = await service.submitTicketFeedback({
        auth: req.auth,
        ticketId: String(req.params.ticketId),
        rating: req.body.rating,
        comment: req.body.comment,
      });
      res.status(200).json({ ticket });
    },

    transition(
      targetStatus:
        | typeof TICKET_STATUS.SERVING
        | typeof TICKET_STATUS.COMPLETED
        | typeof TICKET_STATUS.CANCELLED
        | typeof TICKET_STATUS.NO_SHOW
        | typeof TICKET_STATUS.ABORTED
        | typeof TICKET_STATUS.WAITING,
    ) {
      return async (req: Request, res: Response): Promise<void> => {
        if (!req.auth) throw AppError.unauthorized();
        const result = await service.transitionTicket({
          auth: req.auth,
          ticketId: String(req.params.ticketId),
          targetStatus,
          expectedVersion: req.body?.expectedVersion,
          reason: req.body?.reason,
          idempotencyKey: req.header('idempotency-key'),
          requestId: res.locals.requestId as string | undefined,
        });
        if (result.replayed) {
          res.setHeader('X-Idempotent-Replay', 'true');
        }
        res.status(result.statusCode).json(result.body);
      };
    },
  };
}
