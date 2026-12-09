import type { Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export interface WriteAuditLogInput {
  organizationId: string;
  branchId?: string | null;
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown> | null;
  requestId?: string | null;
}

export function createAuditRepository() {
  return {
    write(db: DbClient, input: WriteAuditLogInput) {
      return db.auditLog.create({
        data: {
          organizationId: input.organizationId,
          branchId: input.branchId ?? null,
          actorUserId: input.actorUserId ?? null,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId ?? null,
          metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          requestId: input.requestId ?? null,
        },
      });
    },

    list(
      db: DbClient,
      params: {
        organizationId: string;
        branchId?: string | null;
        cursor?: string;
        limit: number;
      },
    ) {
      return db.auditLog.findMany({
        where: {
          organizationId: params.organizationId,
          ...(params.branchId ? { branchId: params.branchId } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: params.limit + 1,
        ...(params.cursor
          ? {
              cursor: { id: params.cursor },
              skip: 1,
            }
          : {}),
      });
    },
  };
}

export type AuditRepository = ReturnType<typeof createAuditRepository>;
