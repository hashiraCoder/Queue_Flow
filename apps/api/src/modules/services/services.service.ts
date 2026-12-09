import {
  ERROR_CODES,
  INDUSTRY_TEMPLATES,
  ROLES,
  type IntakeFieldType,
  type ServiceAvailabilityStatus,
  type ServiceDto,
  type ServiceIntakeFieldDto,
} from '@queueflow/shared-types';
import { Prisma } from '../../generated/prisma/client.js';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { assertBranchResourceAccess } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import { createServicesRepository } from './services.repository.js';

function slugifyService(code: string, name: string): string {
  const base = `${code}-${name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return base || code.toLowerCase();
}

export function toIntakeFieldDto(row: {
  id: string;
  serviceId: string;
  key: string;
  label: string;
  fieldType: IntakeFieldType;
  required: boolean;
  optionsJson: unknown;
  placeholder: string | null;
  helpText: string | null;
  sortOrder: number;
  isActive: boolean;
}): ServiceIntakeFieldDto {
  return {
    id: row.id,
    serviceId: row.serviceId,
    key: row.key,
    label: row.label,
    fieldType: row.fieldType,
    required: row.required,
    options: Array.isArray(row.optionsJson) ? (row.optionsJson as string[]) : [],
    placeholder: row.placeholder,
    helpText: row.helpText,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
  };
}

function toServiceDto(row: {
  id: string;
  organizationId: string;
  branchId: string;
  code: string;
  slug: string;
  name: string;
  category: string | null;
  description: string | null;
  defaultDurationSeconds: number;
  ewmaDurationSeconds: number;
  ewmaAlpha: number;
  noShowGraceSeconds: number;
  allowRejoinOnNoShow: boolean;
  maxQueueCapacity: number | null;
  oneActiveTicketPerCustomer: boolean;
  priceMinor: number | null;
  currency: string;
  publicVisible: boolean;
  walkInEnabled: boolean;
  appointmentsEnabled: boolean;
  allowStaffSelection: boolean;
  availabilityStatus: ServiceAvailabilityStatus;
  requiredDocuments: unknown;
  customerInstructions: string | null;
  intakeFields?: Array<{
    id: string;
    serviceId: string;
    key: string;
    label: string;
    fieldType: IntakeFieldType;
    required: boolean;
    optionsJson: unknown;
    placeholder: string | null;
    helpText: string | null;
    sortOrder: number;
    isActive: boolean;
  }>;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): ServiceDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    branchId: row.branchId,
    code: row.code,
    slug: row.slug,
    name: row.name,
    category: row.category,
    description: row.description,
    defaultDurationSeconds: row.defaultDurationSeconds,
    ewmaDurationSeconds: row.ewmaDurationSeconds,
    ewmaAlpha: row.ewmaAlpha,
    noShowGraceSeconds: row.noShowGraceSeconds,
    allowRejoinOnNoShow: row.allowRejoinOnNoShow,
    maxQueueCapacity: row.maxQueueCapacity,
    oneActiveTicketPerCustomer: row.oneActiveTicketPerCustomer,
    priceMinor: row.priceMinor,
    currency: row.currency,
    publicVisible: row.publicVisible,
    walkInEnabled: row.walkInEnabled,
    appointmentsEnabled: row.appointmentsEnabled,
    allowStaffSelection: row.allowStaffSelection,
    availabilityStatus: row.availabilityStatus,
    requiredDocuments: Array.isArray(row.requiredDocuments)
      ? (row.requiredDocuments as string[])
      : [],
    customerInstructions: row.customerInstructions,
    intakeFields: row.intakeFields ? row.intakeFields.map(toIntakeFieldDto) : undefined,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createServicesService(
  repo = createServicesRepository(),
  auditRepo = createAuditRepository(),
) {
  return {
    async listBranchServices(
      auth: AuthContext | undefined,
      branchId: string,
    ): Promise<ServiceDto[]> {
      const branch = await runInTransaction((tx) => repo.findBranch(tx, branchId));
      if (!branch) throw AppError.notFound('Branch not found');
      assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
        ROLES.ORGANIZATION_OWNER,
        ROLES.BRANCH_MANAGER,
        ROLES.COUNTER_OPERATOR,
      ]);

      const rows = await runInTransaction((tx) =>
        repo.listByBranch(tx, branch.organizationId, branch.id),
      );
      return rows.map(toServiceDto);
    },

    async createService(
      auth: AuthContext | undefined,
      branchId: string,
      input: {
        code: string;
        slug?: string;
        name: string;
        category?: string;
        description?: string;
        defaultDurationSeconds: number;
        ewmaAlpha: number;
        noShowGraceSeconds: number;
        allowRejoinOnNoShow: boolean;
        maxQueueCapacity?: number | null;
        oneActiveTicketPerCustomer: boolean;
        priceMinor?: number | null;
        currency?: string;
        publicVisible?: boolean;
        walkInEnabled?: boolean;
        appointmentsEnabled?: boolean;
        allowStaffSelection?: boolean;
        availabilityStatus?: ServiceAvailabilityStatus;
        requiredDocuments?: string[];
        customerInstructions?: string;
        intakeFields?: Array<{
          key: string;
          label: string;
          fieldType: IntakeFieldType;
          required: boolean;
          options: string[];
          placeholder?: string | null;
          helpText?: string | null;
          sortOrder: number;
          isActive: boolean;
        }>;
      },
      requestId?: string,
    ): Promise<ServiceDto> {
      const codeUpper = input.code.toUpperCase();
      const slugLower = (input.slug ?? slugifyService(codeUpper, input.name)).toLowerCase();

      return runInTransaction(async (tx) => {
        const branch = await repo.findBranch(tx, branchId);
        if (!branch || !branch.isActive) {
          throw AppError.notFound('Branch not found');
        }
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const [existingCode, existingSlug] = await Promise.all([
          repo.findByBranchCode(tx, branch.id, codeUpper),
          repo.findByBranchSlug(tx, branch.id, slugLower),
        ]);
        if (existingCode) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
            `Service code ${codeUpper} already exists in this branch`,
          );
        }
        if (existingSlug) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
            `Service slug "${slugLower}" already exists in this branch`,
          );
        }

        const created = await repo.create(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          code: codeUpper,
          slug: slugLower,
          name: input.name,
          category: input.category ?? null,
          description: input.description ?? null,
          defaultDurationSeconds: input.defaultDurationSeconds,
          ewmaDurationSeconds: input.defaultDurationSeconds,
          ewmaAlpha: input.ewmaAlpha,
          noShowGraceSeconds: input.noShowGraceSeconds,
          allowRejoinOnNoShow: input.allowRejoinOnNoShow,
          maxQueueCapacity: input.maxQueueCapacity ?? null,
          oneActiveTicketPerCustomer: input.oneActiveTicketPerCustomer,
          priceMinor: input.priceMinor ?? null,
          currency: input.currency ?? 'INR',
          publicVisible: input.publicVisible ?? true,
          walkInEnabled: input.walkInEnabled ?? true,
          appointmentsEnabled: input.appointmentsEnabled ?? false,
          allowStaffSelection: input.allowStaffSelection ?? false,
          availabilityStatus: input.availabilityStatus ?? 'AVAILABLE',
          requiredDocuments: input.requiredDocuments as Prisma.InputJsonValue | undefined,
          customerInstructions: input.customerInstructions ?? null,
          intakeFields: input.intakeFields,
        });

        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'service.created',
          resourceType: 'service',
          resourceId: created.id,
          metadata: { code: created.code, slug: created.slug, name: created.name },
          requestId: requestId ?? null,
        });

        return toServiceDto(created);
      });
    },

    async applyIndustryStarterServices(
      auth: AuthContext | undefined,
      branchId: string,
      requestId?: string,
    ): Promise<ServiceDto[]> {
      return runInTransaction(async (tx) => {
        const branch = await repo.findBranch(tx, branchId);
        if (!branch || !branch.isActive) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const template = INDUSTRY_TEMPLATES[branch.organization.industry];
        const createdList: ServiceDto[] = [];

        for (const starter of template.starterServices) {
          const existing = await repo.findByBranchCode(tx, branch.id, starter.code);
          if (existing) continue;

          const created = await repo.create(tx, {
            organizationId: branch.organizationId,
            branchId: branch.id,
            code: starter.code,
            slug: starter.slug,
            name: starter.name,
            category: starter.category,
            description: starter.description,
            defaultDurationSeconds: starter.defaultDurationSeconds,
            ewmaDurationSeconds: starter.defaultDurationSeconds,
            ewmaAlpha: 0.2,
            noShowGraceSeconds: template.defaultQueuePolicy.noShowGraceSeconds,
            allowRejoinOnNoShow: template.defaultQueuePolicy.allowRejoinOnNoShow,
            maxQueueCapacity: null,
            oneActiveTicketPerCustomer: template.defaultQueuePolicy.oneActiveTicketPerCustomer,
            priceMinor: starter.priceMinor,
            currency: starter.currency,
            publicVisible: true,
            walkInEnabled: starter.walkInEnabled,
            appointmentsEnabled: starter.appointmentsEnabled,
            allowStaffSelection: starter.allowStaffSelection,
            availabilityStatus: 'AVAILABLE',
            requiredDocuments: starter.requiredDocuments,
            customerInstructions: starter.customerInstructions,
            intakeFields: starter.intakeFields.map((f, idx) => ({
              key: f.key,
              label: f.label,
              fieldType: f.fieldType,
              required: f.required,
              options: f.options ?? [],
              placeholder: f.placeholder ?? null,
              helpText: f.helpText ?? null,
              sortOrder: idx,
              isActive: true,
            })),
          });
          createdList.push(toServiceDto(created));
        }

        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'service.starter_applied',
          resourceType: 'branch',
          resourceId: branch.id,
          metadata: { industry: template.id, createdCount: createdList.length },
          requestId: requestId ?? null,
        });

        return createdList;
      });
    },

    async updateService(
      auth: AuthContext | undefined,
      serviceId: string,
      input: {
        name?: string;
        slug?: string;
        category?: string | null;
        description?: string | null;
        defaultDurationSeconds?: number;
        ewmaAlpha?: number;
        noShowGraceSeconds?: number;
        allowRejoinOnNoShow?: boolean;
        maxQueueCapacity?: number | null;
        oneActiveTicketPerCustomer?: boolean;
        priceMinor?: number | null;
        currency?: string;
        publicVisible?: boolean;
        walkInEnabled?: boolean;
        appointmentsEnabled?: boolean;
        allowStaffSelection?: boolean;
        availabilityStatus?: ServiceAvailabilityStatus;
        requiredDocuments?: string[] | null;
        customerInstructions?: string | null;
        isActive?: boolean;
      },
      requestId?: string,
    ): Promise<ServiceDto> {
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, serviceId);
        if (!existing) throw AppError.notFound('Service not found');
        assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        if (input.slug && input.slug !== existing.slug) {
          const dupSlug = await repo.findByBranchSlug(tx, existing.branchId, input.slug);
          if (dupSlug && dupSlug.id !== existing.id) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              `Service slug "${input.slug}" already exists in this branch`,
            );
          }
        }

        await repo.update(tx, existing.id, existing.organizationId, {
          ...input,
          requiredDocuments:
            input.requiredDocuments === undefined
              ? undefined
              : input.requiredDocuments === null
                ? Prisma.DbNull
                : (input.requiredDocuments as Prisma.InputJsonValue),
        });
        const updated = await repo.findById(tx, existing.id);

        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'service.updated',
          resourceType: 'service',
          resourceId: existing.id,
          metadata: { changes: input },
          requestId: requestId ?? null,
        });

        return toServiceDto(updated!);
      });
    },

    async replaceIntakeFields(
      auth: AuthContext | undefined,
      serviceId: string,
      fields: Array<{
        key: string;
        label: string;
        fieldType: IntakeFieldType;
        required: boolean;
        options: string[];
        placeholder?: string | null;
        helpText?: string | null;
        sortOrder: number;
        isActive: boolean;
      }>,
      requestId?: string,
    ): Promise<ServiceIntakeFieldDto[]> {
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, serviceId);
        if (!existing) throw AppError.notFound('Service not found');
        assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const saved = await repo.replaceIntakeFields(
          tx,
          existing.organizationId,
          existing.branchId,
          existing.id,
          fields,
        );

        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'service.intake_fields_updated',
          resourceType: 'service',
          resourceId: existing.id,
          metadata: { fieldCount: fields.length },
          requestId: requestId ?? null,
        });

        return saved.map(toIntakeFieldDto);
      });
    },

    async deactivateService(
      auth: AuthContext | undefined,
      serviceId: string,
      requestId?: string,
    ): Promise<void> {
      await runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, serviceId);
        if (!existing || !existing.isActive) throw AppError.notFound('Service not found');
        assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        await repo.update(tx, existing.id, existing.organizationId, { isActive: false });
        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'service.deactivated',
          resourceType: 'service',
          resourceId: existing.id,
          requestId: requestId ?? null,
        });
      });
    },
  };
}
