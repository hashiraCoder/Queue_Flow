import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { createInvitationsService, type InvitationsService } from './invitations.service.js';

export function createInvitationsController(
  service: InvitationsService = createInvitationsService(),
) {
  return {
    async list(req: Request, res: Response): Promise<void> {
      const invitations = await service.listInvitations(String(req.params.organizationId));
      res.status(200).json({ invitations });
    },

    async issue(req: Request, res: Response): Promise<void> {
      if (!req.auth?.user) throw AppError.unauthorized();
      const result = await service.issueInvitation({
        organizationId: String(req.params.organizationId),
        invitedByUserId: req.auth.user.id,
        role: req.body.role,
        branchId: req.body.branchId,
        intendedUsername: req.body.intendedUsername,
        intendedEmail: req.body.intendedEmail,
        expiresInHours: req.body.expiresInHours,
        requestId: res.locals.requestId as string | undefined,
      });
      res.status(201).json(result);
    },

    async accept(req: Request, res: Response): Promise<void> {
      if (!req.auth?.user) throw AppError.unauthorized();
      const result = await service.acceptInvitation({
        token: req.body.token,
        user: {
          id: req.auth.user.id,
          username: req.auth.user.username,
          email: req.auth.user.email,
        },
        requestId: res.locals.requestId as string | undefined,
      });
      res.status(200).json(result);
    },

    async revoke(req: Request, res: Response): Promise<void> {
      await service.revokeInvitation(
        String(req.params.organizationId),
        String(req.params.invitationId),
        req.auth?.user?.id,
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  };
}
