import { ROLES, type IndustryType, type OrganizationStatus } from '@queueflow/shared-types';
import type { Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createOrganizationsRepository() {
  return {
    findBySlug(db: DbClient, slug: string) {
      return db.organization.findUnique({ where: { slug } });
    },

    findById(db: DbClient, id: string) {
      return db.organization.findUnique({ where: { id } });
    },

    createWithOwner(
      db: DbClient,
      data: {
        ownerUserId: string;
        name: string;
        slug: string;
        industry: IndustryType;
        description?: string | null;
        logoUrl?: string | null;
        coverImageUrl?: string | null;
        contactPhone?: string | null;
        contactEmail?: string | null;
        website?: string | null;
        publicEnabled?: boolean;
        featureOverrides?: Prisma.InputJsonValue;
      },
    ) {
      return db.organization.create({
        data: {
          name: data.name,
          slug: data.slug,
          industry: data.industry,
          description: data.description ?? null,
          logoUrl: data.logoUrl ?? null,
          coverImageUrl: data.coverImageUrl ?? null,
          contactPhone: data.contactPhone ?? null,
          contactEmail: data.contactEmail ?? null,
          website: data.website ?? null,
          publicEnabled: data.publicEnabled ?? true,
          featureOverrides: data.featureOverrides,
          memberships: {
            create: {
              userId: data.ownerUserId,
              role: ROLES.ORGANIZATION_OWNER,
            },
          },
        },
      });
    },

    listForUser(db: DbClient, userId: string) {
      return db.membership.findMany({
        where: { userId, isActive: true, organization: { isActive: true } },
        include: { organization: true },
        orderBy: { createdAt: 'asc' },
      });
    },

    listAllActive(db: DbClient) {
      return db.organization.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'asc' },
      });
    },

    update(
      db: DbClient,
      id: string,
      data: {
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
        featureOverrides?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
        onboardingCompletedAt?: Date | null;
        isActive?: boolean;
      },
    ) {
      return db.organization.update({
        where: { id },
        data,
      });
    },
  };
}

export type OrganizationsRepository = ReturnType<typeof createOrganizationsRepository>;
