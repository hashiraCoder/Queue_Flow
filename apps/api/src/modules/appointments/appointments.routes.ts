import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  createAuthenticateMiddleware,
  requireCsrf,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import {
  appointmentActionSchema,
  appointmentParamSchema,
  branchAppointmentsParamSchema,
  branchAppointmentsQuerySchema,
  createAppointmentSchema,
  publicSlotsParamSchema,
  publicSlotsQuerySchema,
  rescheduleAppointmentSchema,
} from './appointments.schema.js';
import { createAppointmentsService } from './appointments.service.js';

export function createAppointmentsRouter(options: {
  authResolver?: AuthContextResolver;
  onOutboxCommitted?: () => void;
  getEtaScheduler?: () => EtaScheduler | undefined;
}): Router {
  const router = Router();
  const service = createAppointmentsService({
    onOutboxCommitted: options.onOutboxCommitted,
    getEtaScheduler: options.getEtaScheduler,
  });
  const { requireAnyAuth, requireUserAuth } = createAuthenticateMiddleware(options.authResolver);

  router.get(
    '/public/branches/:slug/slots',
    validateParams(publicSlotsParamSchema),
    validateQuery(publicSlotsQuerySchema),
    async (req: Request, res: Response): Promise<void> => {
      const slots = await service.listAvailableSlots({
        branchSlug: String(req.params.slug),
        serviceId: String(req.query.serviceId),
        dateStr: String(req.query.date),
        staffId: req.query.staffId ? String(req.query.staffId) : undefined,
      });
      res.status(200).json({ slots });
    },
  );

  router.post(
    '/appointments',
    requireAnyAuth,
    requireCsrf,
    validateBody(createAppointmentSchema),
    async (req: Request, res: Response): Promise<void> => {
      const appointment = await service.createAppointment(
        req.auth,
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(201).json({ appointment });
    },
  );

  router.get(
    '/appointments/my',
    requireAnyAuth,
    async (req: Request, res: Response): Promise<void> => {
      const appointments = await service.listMyAppointments(req.auth);
      res.status(200).json({ appointments });
    },
  );

  router.get(
    '/branches/:branchId/appointments',
    requireUserAuth,
    validateParams(branchAppointmentsParamSchema),
    validateQuery(branchAppointmentsQuerySchema),
    async (req: Request, res: Response): Promise<void> => {
      const appointments = await service.listBranchAppointments(
        req.auth,
        String(req.params.branchId),
        req.query.date ? String(req.query.date) : undefined,
      );
      res.status(200).json({ appointments });
    },
  );

  router.post(
    '/appointments/:appointmentId/cancel',
    requireAnyAuth,
    requireCsrf,
    validateParams(appointmentParamSchema),
    validateBody(appointmentActionSchema),
    async (req: Request, res: Response): Promise<void> => {
      const appointment = await service.cancelAppointment(
        req.auth,
        String(req.params.appointmentId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ appointment });
    },
  );

  router.post(
    '/appointments/:appointmentId/reschedule',
    requireAnyAuth,
    requireCsrf,
    validateParams(appointmentParamSchema),
    validateBody(rescheduleAppointmentSchema),
    async (req: Request, res: Response): Promise<void> => {
      const appointment = await service.rescheduleAppointment(
        req.auth,
        String(req.params.appointmentId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ appointment });
    },
  );

  router.post(
    '/appointments/:appointmentId/check-in',
    requireAnyAuth,
    requireCsrf,
    validateParams(appointmentParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const result = await service.checkInAppointment(
        req.auth,
        String(req.params.appointmentId),
        res.locals.requestId as string | undefined,
      );
      res.status(200).json(result);
    },
  );

  return router;
}
