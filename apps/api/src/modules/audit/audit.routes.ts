import { ROLES, type AuditLogDto } from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { createAuthenticateMiddleware, type AuthContextResolver } from '../../middleware/auth.js';
import { validateParams, validateQuery } from '../../middleware/validate.js';
import { getPrisma } from '../../infrastructure/database/prisma.js';
import { assertOrgRoles } from '../../shared/tenant-access.js';
import { createAuditRepository } from './audit.repository.js';

const auditParamsSchema = z.object({
  organizationId: z.string().uuid(),
});

const auditQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export function createAuditRouter(authResolver?: AuthContextResolver): Router {
  const router = Router();
  const repo = createAuditRepository();
  const { requireUserAuth } = createAuthenticateMiddleware(authResolver);

  router.get(
    '/organizations/:organizationId/audit-logs',
    requireUserAuth,
    validateParams(auditParamsSchema),
    validateQuery(auditQuerySchema),
    async (req: Request, res: Response): Promise<void> => {
      const organizationId = String(req.params.organizationId);
      const access = assertOrgRoles(req.auth, organizationId, [
        ROLES.ORGANIZATION_OWNER,
        ROLES.BRANCH_MANAGER,
      ]);

      const query = res.locals.validatedQuery as z.infer<typeof auditQuerySchema>;
      const scopedBranchId = access.branchId ?? query.branchId ?? null;

      const rows = await repo.list(getPrisma(), {
        organizationId,
        branchId: scopedBranchId,
        cursor: query.cursor,
        limit: query.limit,
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const items: AuditLogDto[] = page.map((r) => ({
        id: r.id,
        organizationId: r.organizationId,
        branchId: r.branchId,
        actorUserId: r.actorUserId,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        metadata: (r.metadata as Record<string, unknown> | null) ?? null,
        requestId: r.requestId,
        createdAt: r.createdAt.toISOString(),
      }));

      res.status(200).json({
        items,
        nextCursor: hasMore ? (items[items.length - 1]?.id ?? null) : null,
      });
    },
  );

  return router;
}
