import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { createOrganizationsService } from './organizations.service.js';

export function createOrganizationsController(service = createOrganizationsService()) {
  return {
    async create(req: Request, res: Response): Promise<void> {
      if (!req.auth?.user) throw AppError.unauthorized();
      const org = await service.createOrganization({
        ownerUserId: req.auth.user.id,
        ...req.body,
        requestId: res.locals.requestId as string | undefined,
      });
      res.status(201).json({ organization: org });
    },

    async list(req: Request, res: Response): Promise<void> {
      if (!req.auth?.user) throw AppError.unauthorized();
      const memberships = await service.listUserOrganizations(
        req.auth.user.id,
        req.auth.user.platformRole,
      );
      res.status(200).json({
        organizations: memberships.map((m) => ({
          id: m.organization.id,
          slug: m.organization.slug,
          name: m.organization.name,
          industry: m.organization.industry,
          status: m.organization.status,
          description: m.organization.description,
          publicEnabled: m.organization.publicEnabled,
          onboardingCompletedAt: m.organization.onboardingCompletedAt?.toISOString() ?? null,
          isActive: m.organization.isActive,
          role: m.role,
          branchId: m.branchId,
        })),
      });
    },

    async getById(req: Request, res: Response): Promise<void> {
      const org = await service.getOrganization(req.auth, String(req.params.organizationId));
      res.status(200).json({ organization: org });
    },

    async update(req: Request, res: Response): Promise<void> {
      const org = await service.updateOrganization(
        req.auth,
        String(req.params.organizationId),
        req.body,
        res.locals.requestId as string | undefined,
      );
      res.status(200).json({ organization: org });
    },

    async remove(req: Request, res: Response): Promise<void> {
      await service.deactivateOrganization(
        req.auth,
        String(req.params.organizationId),
        res.locals.requestId as string | undefined,
      );
      res.status(204).send();
    },
  };
}
