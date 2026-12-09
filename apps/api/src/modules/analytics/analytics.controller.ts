import { ROLES } from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { assertOrgRoles } from '../../shared/tenant-access.js';
import type {
  AnalyticsFilterQuery,
  CounterUtilizationQuery,
  RecomputeDailyBody,
} from './analytics.schema.js';
import { createAnalyticsService, type AnalyticsService } from './analytics.service.js';

function authorizeAnalyticsAccess(
  req: Request,
  organizationId: string,
  requestedBranchId?: string,
): string | null {
  const access = assertOrgRoles(req.auth, organizationId, [
    ROLES.ORGANIZATION_OWNER,
    ROLES.BRANCH_MANAGER,
  ]);

  if (access.branchId && requestedBranchId && requestedBranchId !== access.branchId) {
    throw AppError.forbidden('Your membership is scoped to a different branch');
  }

  return access.branchId;
}

export function createAnalyticsController(service: AnalyticsService = createAnalyticsService()) {
  return {
    overview: async (req: Request, res: Response): Promise<void> => {
      const filter = res.locals.validatedQuery as AnalyticsFilterQuery;
      const scopedBranchId = authorizeAnalyticsAccess(req, filter.organizationId, filter.branchId);
      const data = await service.getOverview(filter, scopedBranchId);
      res.status(200).json(data);
    },

    waitingTimes: async (req: Request, res: Response): Promise<void> => {
      const filter = res.locals.validatedQuery as AnalyticsFilterQuery;
      const scopedBranchId = authorizeAnalyticsAccess(req, filter.organizationId, filter.branchId);
      const data = await service.getWaitingTimes(filter, scopedBranchId);
      res.status(200).json(data);
    },

    peakHours: async (req: Request, res: Response): Promise<void> => {
      const filter = res.locals.validatedQuery as AnalyticsFilterQuery;
      const scopedBranchId = authorizeAnalyticsAccess(req, filter.organizationId, filter.branchId);
      const data = await service.getPeakHours(filter, scopedBranchId);
      res.status(200).json(data);
    },

    counterUtilization: async (req: Request, res: Response): Promise<void> => {
      const filter = res.locals.validatedQuery as CounterUtilizationQuery;
      const scopedBranchId = authorizeAnalyticsAccess(req, filter.organizationId, filter.branchId);
      const data = await service.getCounterUtilization(filter, scopedBranchId);
      res.status(200).json(data);
    },

    recomputeDaily: async (req: Request, res: Response): Promise<void> => {
      const body = req.body as RecomputeDailyBody;
      assertOrgRoles(req.auth, body.organizationId, [ROLES.ORGANIZATION_OWNER]);
      const result = await service.recomputeDailyMetrics(body);
      res.status(200).json(result);
    },
  };
}
