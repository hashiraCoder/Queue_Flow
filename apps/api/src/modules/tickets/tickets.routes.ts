import { TICKET_STATUS } from '@queueflow/shared-types';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { createTicketsController } from './tickets.controller.js';
import {
  abortTicketSchema,
  callNextBodySchema,
  cancelTicketSchema,
  counterCallNextParamSchema,
  expectedVersionSchema,
  submitFeedbackSchema,
  ticketParamSchema,
  transferTicketSchema,
} from './tickets.schema.js';
import { createTicketsService, type TicketsServiceHooks } from './tickets.service.js';

export interface TicketsRouterOptions extends TicketsServiceHooks {
  authResolver?: AuthContextResolver;
}

export function createTicketsRouter(options: TicketsRouterOptions = {}): Router {
  const router = Router();
  const service = createTicketsService(undefined, undefined, undefined, {
    onOutboxCommitted: options.onOutboxCommitted,
    getJobScheduler: options.getJobScheduler,
    getEtaScheduler: options.getEtaScheduler,
  });
  const controller = createTicketsController(service);
  const { requireAnyAuth, requireUserAuth } = createAuthenticateMiddleware(options.authResolver);

  router.get(
    '/counters/:counterId/workspace',
    requireUserAuth,
    validateParams(counterCallNextParamSchema),
    controller.getCounterWorkspace,
  );

  router.post(
    '/counters/:counterId/call-next',
    requireUserAuth,
    requireCsrf,
    validateParams(counterCallNextParamSchema),
    validateBody(callNextBodySchema),
    controller.callNext,
  );

  router.get('/tickets/my', requireAnyAuth, controller.listMine);

  router.get(
    '/tickets/:ticketId',
    requireAnyAuth,
    validateParams(ticketParamSchema),
    controller.getSnapshot,
  );

  router.get(
    '/tickets/:ticketId/events',
    requireAnyAuth,
    validateParams(ticketParamSchema),
    controller.getEvents,
  );

  router.post(
    '/tickets/:ticketId/check-in',
    requireUserAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(expectedVersionSchema),
    controller.transition(TICKET_STATUS.SERVING),
  );

  router.post(
    '/tickets/:ticketId/recall',
    requireUserAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(expectedVersionSchema),
    controller.recall,
  );

  router.post(
    '/tickets/:ticketId/transfer',
    requireUserAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(transferTicketSchema),
    controller.transfer,
  );

  router.post(
    '/tickets/:ticketId/complete',
    requireUserAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(expectedVersionSchema),
    controller.transition(TICKET_STATUS.COMPLETED),
  );

  router.post(
    '/tickets/:ticketId/cancel',
    requireAnyAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(cancelTicketSchema),
    controller.transition(TICKET_STATUS.CANCELLED),
  );

  router.post(
    '/tickets/:ticketId/mark-no-show',
    requireUserAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(expectedVersionSchema),
    controller.transition(TICKET_STATUS.NO_SHOW),
  );

  router.post(
    '/tickets/:ticketId/abort',
    requireUserAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(abortTicketSchema),
    controller.transition(TICKET_STATUS.ABORTED),
  );

  router.post(
    '/tickets/:ticketId/rejoin',
    requireAnyAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(expectedVersionSchema),
    controller.transition(TICKET_STATUS.WAITING),
  );

  router.post(
    '/tickets/:ticketId/feedback',
    requireAnyAuth,
    requireCsrf,
    validateParams(ticketParamSchema),
    validateBody(submitFeedbackSchema),
    controller.submitFeedback,
  );

  return router;
}
