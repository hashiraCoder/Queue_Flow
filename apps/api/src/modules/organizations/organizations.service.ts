import {
  ERROR_CODES,
  ROLES,
  type IndustryFeatureFlags,
  type IndustryType,
  type OrganizationDto,
  type OrganizationStatus,
} from '@queueflow/shared-types';
import { Prisma } from '../../generated/prisma/client.js';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { assertOrgMembership, assertOrgRoles } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import {
  createOrganizationsRepository,
  type OrganizationsRepository,
} from './organizations.repository.js';

export function toOrganizationDto(row: {
  id: string;
  slug: string;
  name: string;
  industry: IndustryType;
  status: OrganizationStatus;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  website: string | null;
  publicEnabled: boolean;
  featureOverrides: unknown;
  onboardingCompletedAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): OrganizationDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    industry: row.industry,
    status: row.status,
    description: row.description,
    logoUrl: row.logoUrl,
    coverImageUrl: row.coverImageUrl,
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    website: row.website,
    publicEnabled: row.publicEnabled,
    featureOverrides: (row.featureOverrides as Partial<IndustryFeatureFlags> | null) ?? null,
    onboardingCompletedAt: row.onboardingCompletedAt?.toISOString() ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createOrganizationsService(
  repo: OrganizationsRepository = createOrganizationsRepository(),
  auditRepo = createAuditRepository(),
) {
  return {
    async createOrganization(input: {
      ownerUserId: string;
      name: string;
      slug: string;
      industry?: IndustryType;
      description?: string;
      logoUrl?: string;
      coverImageUrl?: string;
      contactPhone?: string;
      contactEmail?: string;
      website?: string;
      publicEnabled?: boolean;
      featureOverrides?: Partial<IndustryFeatureFlags>;
      requestId?: string;
    }) {
      const slugLower = input.slug.toLowerCase();
      return runInTransaction(async (tx) => {
        const existing = await repo.findBySlug(tx, slugLower);
        if (existing) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
            'Organization slug is already taken',
          );
        }

        const org = await repo.createWithOwner(tx, {
          ownerUserId: input.ownerUserId,
          name: input.name,
          slug: slugLower,
          industry: input.industry ?? 'GENERAL',
          description: input.description ?? null,
          logoUrl: input.logoUrl ?? null,
          coverImageUrl: input.coverImageUrl ?? null,
          contactPhone: input.contactPhone ?? null,
          contactEmail: input.contactEmail ?? null,
          website: input.website ?? null,
          publicEnabled: input.publicEnabled ?? true,
          featureOverrides: input.featureOverrides as Prisma.InputJsonValue | undefined,
        });

        await auditRepo.write(tx, {
          organizationId: org.id,
          actorUserId: input.ownerUserId,
          action: 'organization.created',
          resourceType: 'organization',
          resourceId: org.id,
          metadata: { slug: org.slug, name: org.name, industry: org.industry },
          requestId: input.requestId ?? null,
        });

        return toOrganizationDto(org);
      });
    },

    async listUserOrganizations(userId: string, platformRole?: string | null) {
      return runInTransaction(async (tx) => {
        const memberships = await repo.listForUser(tx, userId);
        if (platformRole !== ROLES.PLATFORM_SUPER_ADMIN) {
          return memberships;
        }
        const byOrgId = new Map(memberships.map((m) => [m.organization.id, m]));
        const allOrgs = await repo.listAllActive(tx);
        for (const org of allOrgs) {
          if (!byOrgId.has(org.id)) {
            byOrgId.set(org.id, {
              id: `superadmin-${org.id}`,
              userId,
              organizationId: org.id,
              role: ROLES.PLATFORM_SUPER_ADMIN,
              branchId: null,
              isActive: true,
              createdAt: org.createdAt,
              updatedAt: org.updatedAt,
              organization: org,
            });
          }
        }
        return Array.from(byOrgId.values());
      });
    },

    async getOrganization(auth: AuthContext | undefined, organizationId: string) {
      assertOrgMembership(auth, organizationId);
      const org = await runInTransaction((tx) => repo.findById(tx, organizationId));
      if (!org || !org.isActive) {
        throw AppError.notFound('Organization not found');
      }
      return toOrganizationDto(org);
    },

    async updateOrganization(
      auth: AuthContext | undefined,
      organizationId: string,
      input: {
        name?: string;
        industry?: IndustryType;
        status?: OrganizationStatus;
        description?: string | null;
        logoUrl?: string | null;
        coverImageUrl?: string | null;
        contactPhone?: string | null;
        contactEmail?: string | null;
        website?: string | null;
        publicEnabled?: boolean;
        featureOverrides?: Partial<IndustryFeatureFlags> | null;
        markOnboardingComplete?: boolean;
        isActive?: boolean;
      },
      requestId?: string,
    ) {
      assertOrgRoles(auth, organizationId, [ROLES.ORGANIZATION_OWNER]);
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, organizationId);
        if (!existing) {
          throw AppError.notFound('Organization not found');
        }
        const updated = await repo.update(tx, organizationId, {
          name: input.name,
          industry: input.industry,
          status: input.status,
          description: input.description,
          logoUrl: input.logoUrl,
          coverImageUrl: input.coverImageUrl,
          contactPhone: input.contactPhone,
          contactEmail: input.contactEmail,
          website: input.website,
          publicEnabled: input.publicEnabled,
          featureOverrides:
            input.featureOverrides === null
              ? Prisma.DbNull
              : (input.featureOverrides as Prisma.InputJsonValue | undefined),
          onboardingCompletedAt: input.markOnboardingComplete
            ? (existing.onboardingCompletedAt ?? new Date())
            : undefined,
          isActive: input.isActive,
        });
        await auditRepo.write(tx, {
          organizationId,
          actorUserId: auth?.user?.id ?? null,
          action: 'organization.updated',
          resourceType: 'organization',
          resourceId: organizationId,
          metadata: { changes: input },
          requestId: requestId ?? null,
        });
        return toOrganizationDto(updated);
      });
    },

    async deactivateOrganization(
      auth: AuthContext | undefined,
      organizationId: string,
      requestId?: string,
    ) {
      assertOrgRoles(auth, organizationId, [ROLES.ORGANIZATION_OWNER]);
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, organizationId);
        if (!existing) {
          throw AppError.notFound('Organization not found');
        }
        await repo.update(tx, organizationId, { isActive: false, status: 'ARCHIVED' });
        await auditRepo.write(tx, {
          organizationId,
          actorUserId: auth?.user?.id ?? null,
          action: 'organization.deactivated',
          resourceType: 'organization',
          resourceId: organizationId,
          requestId: requestId ?? null,
        });
      });
    },
  };
}
