import { INDUSTRIES, ORGANIZATION_STATUS } from '@queueflow/shared-types';
import { z } from 'zod';

const featureOverridesSchema = z
  .object({
    enableStaffSelection: z.boolean().optional(),
    enableAppointments: z.boolean().optional(),
    enableServicePricing: z.boolean().optional(),
    enableDocumentChecklists: z.boolean().optional(),
    enableKiosk: z.boolean().optional(),
  })
  .partial();

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'),
  industry: z
    .enum([INDUSTRIES.HEALTHCARE, INDUSTRIES.SALON, INDUSTRIES.EDUCATION, INDUSTRIES.GENERAL])
    .default(INDUSTRIES.GENERAL),
  description: z.string().trim().max(1000).optional(),
  logoUrl: z.string().trim().url().max(500).optional(),
  coverImageUrl: z.string().trim().url().max(500).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  contactEmail: z.string().trim().email().max(320).optional(),
  website: z.string().trim().url().max(320).optional(),
  publicEnabled: z.boolean().default(true),
  featureOverrides: featureOverridesSchema.optional(),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  industry: z
    .enum([INDUSTRIES.HEALTHCARE, INDUSTRIES.SALON, INDUSTRIES.EDUCATION, INDUSTRIES.GENERAL])
    .optional(),
  status: z
    .enum([
      ORGANIZATION_STATUS.DRAFT,
      ORGANIZATION_STATUS.ACTIVE,
      ORGANIZATION_STATUS.PAUSED,
      ORGANIZATION_STATUS.ARCHIVED,
    ])
    .optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  logoUrl: z.string().trim().url().max(500).nullable().optional(),
  coverImageUrl: z.string().trim().url().max(500).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  contactEmail: z.string().trim().email().max(320).nullable().optional(),
  website: z.string().trim().url().max(320).nullable().optional(),
  publicEnabled: z.boolean().optional(),
  featureOverrides: featureOverridesSchema.nullable().optional(),
  markOnboardingComplete: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const organizationParamSchema = z.object({
  organizationId: z.string().uuid(),
});
