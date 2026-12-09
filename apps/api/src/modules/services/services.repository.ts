import type { IntakeFieldType, ServiceAvailabilityStatus } from '@queueflow/shared-types';
import type { Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createServicesRepository() {
  return {
    findBranch(db: DbClient, branchId: string) {
      return db.branch.findUnique({
        where: { id: branchId },
        include: { organization: true },
      });
    },

    listByBranch(db: DbClient, organizationId: string, branchId: string) {
      return db.service.findMany({
        where: { organizationId, branchId },
        include: { intakeFields: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
        orderBy: [{ code: 'asc' }, { createdAt: 'asc' }],
      });
    },

    findById(db: DbClient, id: string) {
      return db.service.findUnique({
        where: { id },
        include: { intakeFields: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
      });
    },

    findByBranchCode(db: DbClient, branchId: string, code: string) {
      return db.service.findUnique({
        where: { branchId_code: { branchId, code } },
      });
    },

    findByBranchSlug(db: DbClient, branchId: string, slug: string) {
      return db.service.findUnique({
        where: { branchId_slug: { branchId, slug } },
      });
    },

    create(
      db: DbClient,
      data: {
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
        requiredDocuments?: Prisma.InputJsonValue;
        customerInstructions: string | null;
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
    ) {
      const { intakeFields, ...serviceData } = data;
      return db.service.create({
        data: {
          ...serviceData,
          ...(intakeFields && intakeFields.length > 0
            ? {
                intakeFields: {
                  create: intakeFields.map((f, idx) => ({
                    key: f.key,
                    label: f.label,
                    fieldType: f.fieldType,
                    required: f.required,
                    optionsJson: f.options,
                    placeholder: f.placeholder ?? null,
                    helpText: f.helpText ?? null,
                    sortOrder: f.sortOrder ?? idx,
                    isActive: f.isActive ?? true,
                  })),
                },
              }
            : {}),
        },
        include: { intakeFields: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
      });
    },

    update(
      db: DbClient,
      id: string,
      organizationId: string,
      data: {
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
        requiredDocuments?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
        customerInstructions?: string | null;
        isActive?: boolean;
      },
    ) {
      return db.service.updateMany({
        where: { id, organizationId },
        data,
      });
    },

    listIntakeFields(db: DbClient, serviceId: string) {
      return db.serviceIntakeField.findMany({
        where: { serviceId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
    },

    async replaceIntakeFields(
      db: DbClient,
      organizationId: string,
      branchId: string,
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
    ) {
      await db.serviceIntakeField.deleteMany({
        where: { organizationId, branchId, serviceId },
      });
      if (fields.length > 0) {
        await db.serviceIntakeField.createMany({
          data: fields.map((f, idx) => ({
            organizationId,
            branchId,
            serviceId,
            key: f.key,
            label: f.label,
            fieldType: f.fieldType,
            required: f.required,
            optionsJson: f.options,
            placeholder: f.placeholder ?? null,
            helpText: f.helpText ?? null,
            sortOrder: f.sortOrder ?? idx,
            isActive: f.isActive ?? true,
          })),
        });
      }
      return this.listIntakeFields(db, serviceId);
    },
  };
}
