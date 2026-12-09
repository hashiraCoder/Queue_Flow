import { INTAKE_FIELD_TYPES, SERVICE_AVAILABILITY_STATUS } from '@queueflow/shared-types';
import { z } from 'zod';

export const serviceBranchParamSchema = z.object({
  branchId: z.string().uuid(),
});

export const serviceParamSchema = z.object({
  serviceId: z.string().uuid(),
});

export const intakeFieldInputSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[a-zA-Z0-9_]+$/, 'Field key must be alphanumeric or underscores'),
  label: z.string().trim().min(1).max(120),
  fieldType: z
    .enum([
      INTAKE_FIELD_TYPES.TEXT,
      INTAKE_FIELD_TYPES.TEXTAREA,
      INTAKE_FIELD_TYPES.SELECT,
      INTAKE_FIELD_TYPES.BOOLEAN,
      INTAKE_FIELD_TYPES.NUMBER,
    ])
    .default(INTAKE_FIELD_TYPES.TEXT),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  placeholder: z.string().trim().max(160).nullable().optional(),
  helpText: z.string().trim().max(240).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(500).default(0),
  isActive: z.boolean().default(true),
});

export const upsertIntakeFieldsSchema = z.object({
  fields: z.array(intakeFieldInputSchema).max(25),
});

export const createServiceSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(16)
    .regex(/^[A-Za-z0-9-]+$/, 'Code must be alphanumeric or hyphenated'),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens')
    .optional(),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().max(80).optional(),
  description: z.string().trim().max(500).optional(),
  defaultDurationSeconds: z.coerce.number().int().min(30).max(14400).default(300),
  ewmaAlpha: z.coerce.number().min(0.05).max(0.95).default(0.2),
  noShowGraceSeconds: z.coerce.number().int().min(30).max(3600).default(180),
  allowRejoinOnNoShow: z.boolean().default(false),
  maxQueueCapacity: z.coerce.number().int().min(1).max(10000).nullable().optional(),
  oneActiveTicketPerCustomer: z.boolean().default(true),
  priceMinor: z.coerce.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.string().trim().min(3).max(8).default('INR'),
  publicVisible: z.boolean().default(true),
  walkInEnabled: z.boolean().default(true),
  appointmentsEnabled: z.boolean().default(false),
  allowStaffSelection: z.boolean().default(false),
  availabilityStatus: z
    .enum([
      SERVICE_AVAILABILITY_STATUS.AVAILABLE,
      SERVICE_AVAILABILITY_STATUS.PAUSED,
      SERVICE_AVAILABILITY_STATUS.UNAVAILABLE,
    ])
    .default(SERVICE_AVAILABILITY_STATUS.AVAILABLE),
  requiredDocuments: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  customerInstructions: z.string().trim().max(500).optional(),
  intakeFields: z.array(intakeFieldInputSchema).max(25).optional(),
});

export const updateServiceSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens')
    .optional(),
  category: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  defaultDurationSeconds: z.coerce.number().int().min(30).max(14400).optional(),
  ewmaAlpha: z.coerce.number().min(0.05).max(0.95).optional(),
  noShowGraceSeconds: z.coerce.number().int().min(30).max(3600).optional(),
  allowRejoinOnNoShow: z.boolean().optional(),
  maxQueueCapacity: z.coerce.number().int().min(1).max(10000).nullable().optional(),
  oneActiveTicketPerCustomer: z.boolean().optional(),
  priceMinor: z.coerce.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  publicVisible: z.boolean().optional(),
  walkInEnabled: z.boolean().optional(),
  appointmentsEnabled: z.boolean().optional(),
  allowStaffSelection: z.boolean().optional(),
  availabilityStatus: z
    .enum([
      SERVICE_AVAILABILITY_STATUS.AVAILABLE,
      SERVICE_AVAILABILITY_STATUS.PAUSED,
      SERVICE_AVAILABILITY_STATUS.UNAVAILABLE,
    ])
    .optional(),
  requiredDocuments: z.array(z.string().trim().min(1).max(200)).max(20).nullable().optional(),
  customerInstructions: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
});
