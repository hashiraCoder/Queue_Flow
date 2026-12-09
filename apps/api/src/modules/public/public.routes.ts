import {
  resolveIndustryTemplate,
  type IndustryFeatureFlags,
  type IntakeFieldType,
  type PublicBranchDirectoryDto,
  type PublicBranchSummaryDto,
  type PublicDisplayBoardDto,
  type PublicOrganizationPortalDto,
  type QueueStatus,
  type TicketStatus,
} from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import {
  createNonCriticalCache,
  type NonCriticalCache,
} from '../../infrastructure/cache/lru-cache.js';
import { getPrisma } from '../../infrastructure/database/prisma.js';
import { validateParams } from '../../middleware/validate.js';
import { AppError } from '../../shared/errors.js';

const slugParamSchema = z.object({
  slug: z.string().trim().min(1).max(80),
});

function safeCacheGet<T extends object>(cache: NonCriticalCache, key: string): T | undefined {
  try {
    return cache.get<T>(key);
  } catch {
    return undefined;
  }
}

function safeCacheSet<T extends object>(
  cache: NonCriticalCache,
  key: string,
  value: T,
  ttlMs: number,
): void {
  try {
    cache.set(key, value, ttlMs);
  } catch {
    // Cache write errors must never break authoritative PostgreSQL responses
  }
}

export function createPublicRouter(cache: NonCriticalCache = createNonCriticalCache()): Router {
  const router = Router();

  router.get('/public/branches', async (_req: Request, res: Response): Promise<void> => {
    const cacheKey = 'public:branches:v2';
    const cached = safeCacheGet<{ branches: PublicBranchSummaryDto[] }>(cache, cacheKey);
    if (cached) {
      res.status(200).json(cached);
      return;
    }

    const prisma = getPrisma();
    const branches = await prisma.branch.findMany({
      where: {
        isActive: true,
        organization: { isActive: true, publicEnabled: true, status: 'ACTIVE' },
      },
      include: {
        organization: { select: { name: true, slug: true, industry: true } },
      },
      orderBy: { name: 'asc' },
      take: 100,
    });

    const payload: { branches: PublicBranchSummaryDto[] } = {
      branches: branches.map((b) => ({
        id: b.id,
        slug: b.slug,
        name: b.name,
        organizationSlug: b.organization.slug,
        organizationName: b.organization.name,
        industry: b.organization.industry,
        operationalStatus: b.operationalStatus,
        timezone: b.timezone,
        address: b.address,
      })),
    };
    safeCacheSet(cache, cacheKey, payload, 10_000);
    res.status(200).json(payload);
  });

  router.get(
    '/public/organizations/:slug',
    validateParams(slugParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const slug = String(req.params.slug).toLowerCase();
      const cacheKey = `public:organization:v2:${slug}`;
      const cached = safeCacheGet<PublicOrganizationPortalDto>(cache, cacheKey);
      if (cached) {
        res.status(200).json(cached);
        return;
      }

      const prisma = getPrisma();
      const org = await prisma.organization.findUnique({
        where: { slug },
        include: {
          branches: {
            where: { isActive: true },
            orderBy: { name: 'asc' },
          },
        },
      });

      if (!org || !org.isActive || !org.publicEnabled || org.status !== 'ACTIVE') {
        throw AppError.notFound('Organization portal not found');
      }

      const template = resolveIndustryTemplate(
        org.industry,
        org.featureOverrides as Partial<IndustryFeatureFlags> | null,
      );

      const payload: PublicOrganizationPortalDto = {
        organization: {
          id: org.id,
          slug: org.slug,
          name: org.name,
          industry: org.industry,
          description: org.description,
          logoUrl: org.logoUrl,
          coverImageUrl: org.coverImageUrl,
          website: org.website,
          contactPhone: org.contactPhone,
          contactEmail: org.contactEmail,
          template,
        },
        branches: org.branches.map((b) => ({
          id: b.id,
          slug: b.slug,
          name: b.name,
          timezone: b.timezone,
          address: b.address,
          operationalStatus: b.operationalStatus,
          temporaryClosureReason: b.temporaryClosureReason,
          reopensAt: b.reopensAt?.toISOString() ?? null,
        })),
      };

      safeCacheSet(cache, cacheKey, payload, 15_000);
      res.status(200).json(payload);
    },
  );

  router.get(
    '/public/branches/:slug/services',
    validateParams(slugParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const slug = String(req.params.slug).toLowerCase();
      const cacheKey = `public:branch-services:v2:${slug}`;
      const cached = safeCacheGet<PublicBranchDirectoryDto>(cache, cacheKey);
      if (cached) {
        res.status(200).json(cached);
        return;
      }

      const prisma = getPrisma();
      const branch = await prisma.branch.findUnique({
        where: { slug },
        include: {
          organization: true,
          weeklyHours: { orderBy: { dayOfWeek: 'asc' } },
          staff: {
            where: { isActive: true, publicVisible: true },
            include: {
              serviceAssignments: { select: { serviceId: true } },
            },
            orderBy: { displayName: 'asc' },
          },
          services: {
            where: { isActive: true, publicVisible: true },
            orderBy: { code: 'asc' },
            include: {
              intakeFields: {
                where: { isActive: true },
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              },
              queues: {
                where: { status: { in: ['OPEN', 'PAUSED'] } },
                orderBy: { createdAt: 'desc' },
                take: 1,
                include: {
                  _count: {
                    select: {
                      tickets: {
                        where: { status: 'WAITING' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (
        !branch ||
        !branch.isActive ||
        !branch.organization.isActive ||
        !branch.organization.publicEnabled
      ) {
        throw AppError.notFound('Branch directory not found');
      }

      const org = branch.organization;
      const template = resolveIndustryTemplate(
        org.industry,
        org.featureOverrides as Partial<IndustryFeatureFlags> | null,
      );

      const payload: PublicBranchDirectoryDto = {
        organization: {
          id: org.id,
          slug: org.slug,
          name: org.name,
          industry: org.industry,
          description: org.description,
          logoUrl: org.logoUrl,
          website: org.website,
          contactPhone: org.contactPhone,
          template,
        },
        branch: {
          id: branch.id,
          slug: branch.slug,
          name: branch.name,
          timezone: branch.timezone,
          address: branch.address,
          contactPhone: branch.contactPhone,
          customerInstructions: branch.customerInstructions,
          operationalStatus: branch.operationalStatus,
          temporaryClosureReason: branch.temporaryClosureReason,
          reopensAt: branch.reopensAt?.toISOString() ?? null,
          weeklyHours: branch.weeklyHours.map((h) => ({
            id: h.id,
            branchId: h.branchId,
            dayOfWeek: h.dayOfWeek,
            openTime: h.openTime,
            closeTime: h.closeTime,
            isClosed: h.isClosed,
          })),
        },
        staff: branch.staff.map((s) => ({
          id: s.id,
          displayName: s.displayName,
          title: s.title,
          photoUrl: s.photoUrl,
          status: s.status,
          serviceIds: s.serviceAssignments.map((a) => a.serviceId),
        })),
        services: branch.services.map((svc) => {
          const activeQueue = svc.queues[0];
          return {
            id: svc.id,
            code: svc.code,
            slug: svc.slug,
            name: svc.name,
            category: svc.category,
            description: svc.description,
            defaultDurationSeconds: svc.defaultDurationSeconds,
            ewmaDurationSeconds: svc.ewmaDurationSeconds,
            priceMinor: svc.priceMinor,
            currency: svc.currency,
            walkInEnabled: svc.walkInEnabled,
            appointmentsEnabled: svc.appointmentsEnabled,
            allowStaffSelection: svc.allowStaffSelection,
            availabilityStatus: svc.availabilityStatus,
            requiredDocuments: Array.isArray(svc.requiredDocuments)
              ? (svc.requiredDocuments as string[])
              : [],
            customerInstructions: svc.customerInstructions,
            intakeFields: svc.intakeFields.map((f) => ({
              id: f.id,
              serviceId: f.serviceId,
              key: f.key,
              label: f.label,
              fieldType: f.fieldType as IntakeFieldType,
              required: f.required,
              options: Array.isArray(f.optionsJson) ? (f.optionsJson as string[]) : [],
              placeholder: f.placeholder,
              helpText: f.helpText,
              sortOrder: f.sortOrder,
              isActive: f.isActive,
            })),
            openQueue: activeQueue
              ? {
                  id: activeQueue.id,
                  name: activeQueue.name,
                  status: activeQueue.status as QueueStatus,
                  waitingCount: activeQueue._count.tickets,
                }
              : null,
          };
        }),
      };

      safeCacheSet(cache, cacheKey, payload, 10_000);
      res.status(200).json(payload);
    },
  );

  router.get(
    '/public/display/:slug',
    validateParams(slugParamSchema),
    async (req: Request, res: Response): Promise<void> => {
      const slug = String(req.params.slug).toLowerCase();
      const prisma = getPrisma();

      const branch = await prisma.branch.findUnique({
        where: { slug },
        include: {
          organization: { select: { isActive: true } },
          services: {
            where: { isActive: true },
            orderBy: { code: 'asc' },
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
        },
      });

      if (!branch || !branch.isActive || !branch.organization.isActive) {
        throw AppError.notFound('Public display board not found');
      }

      // Strictly project zero PII: only displayToken, status, counter name, and timestamps
      const activeTickets = await prisma.ticket.findMany({
        where: {
          branchId: branch.id,
          status: { in: ['CALLED', 'SERVING'] },
        },
        orderBy: [{ calledAt: 'desc' }],
        select: {
          id: true,
          displayToken: true,
          status: true,
          counterId: true,
          calledAt: true,
          servingStartedAt: true,
          counter: { select: { name: true } },
          service: { select: { name: true } },
        },
      });

      const waitingGrouped = await prisma.ticket.groupBy({
        by: ['serviceId'],
        where: {
          branchId: branch.id,
          status: 'WAITING',
        },
        _count: { _all: true },
      });
      const waitingMap = new Map<string, number>();
      for (const row of waitingGrouped) {
        waitingMap.set(row.serviceId, row._count._all);
      }

      const payload: PublicDisplayBoardDto = {
        branch: {
          id: branch.id,
          slug: branch.slug,
          name: branch.name,
          timezone: branch.timezone,
        },
        activeTokens: activeTickets.map((t) => ({
          ticketId: t.id,
          displayToken: t.displayToken,
          status: t.status as TicketStatus,
          counterId: t.counterId,
          counterName: t.counter?.name ?? null,
          serviceName: t.service.name,
          calledAt: t.calledAt?.toISOString() ?? null,
          servingStartedAt: t.servingStartedAt?.toISOString() ?? null,
        })),
        waitingCountsByService: branch.services.map((s) => ({
          serviceId: s.id,
          serviceName: s.name,
          serviceCode: s.code,
          waitingCount: waitingMap.get(s.id) ?? 0,
        })),
        updatedAt: new Date().toISOString(),
      };

      res.status(200).json(payload);
    },
  );

  return router;
}
