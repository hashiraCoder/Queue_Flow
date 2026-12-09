import type { BranchOperationalStatus } from '@queueflow/shared-types';
import type { Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createBranchesRepository() {
  return {
    listByOrganization(db: DbClient, organizationId: string, branchId?: string | null) {
      return db.branch.findMany({
        where: {
          organizationId,
          ...(branchId ? { id: branchId } : {}),
        },
        include: { weeklyHours: { orderBy: { dayOfWeek: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      });
    },

    findById(db: DbClient, id: string) {
      return db.branch.findUnique({
        where: { id },
        include: { weeklyHours: { orderBy: { dayOfWeek: 'asc' } } },
      });
    },

    findBySlug(db: DbClient, slug: string) {
      return db.branch.findUnique({ where: { slug } });
    },

    create(
      db: DbClient,
      data: {
        organizationId: string;
        slug: string;
        name: string;
        timezone: string;
        address: string | null;
        contactPhone: string | null;
        customerInstructions: string | null;
        operationalStatus: BranchOperationalStatus;
        operatingHours?: Prisma.InputJsonValue;
      },
    ) {
      return db.branch.create({
        data,
        include: { weeklyHours: { orderBy: { dayOfWeek: 'asc' } } },
      });
    },

    update(
      db: DbClient,
      id: string,
      organizationId: string,
      data: {
        name?: string;
        timezone?: string;
        address?: string | null;
        contactPhone?: string | null;
        customerInstructions?: string | null;
        operationalStatus?: BranchOperationalStatus;
        temporaryClosureReason?: string | null;
        reopensAt?: Date | null;
        operatingHours?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
        isActive?: boolean;
      },
    ) {
      return db.branch.updateMany({
        where: { id, organizationId },
        data,
      });
    },

    listWeeklyHours(db: DbClient, organizationId: string, branchId: string) {
      return db.branchOperatingHours.findMany({
        where: { organizationId, branchId },
        orderBy: { dayOfWeek: 'asc' },
      });
    },

    async replaceWeeklyHours(
      db: DbClient,
      organizationId: string,
      branchId: string,
      days: Array<{
        dayOfWeek: number;
        openTime: string | null;
        closeTime: string | null;
        isClosed: boolean;
      }>,
    ) {
      await db.branchOperatingHours.deleteMany({
        where: { organizationId, branchId },
      });
      await db.branchOperatingHours.createMany({
        data: days.map((d) => ({
          organizationId,
          branchId,
          dayOfWeek: d.dayOfWeek,
          openTime: d.isClosed ? null : d.openTime,
          closeTime: d.isClosed ? null : d.closeTime,
          isClosed: d.isClosed,
        })),
      });
      return this.listWeeklyHours(db, organizationId, branchId);
    },

    listHolidays(db: DbClient, organizationId: string, branchId: string) {
      return db.holidayException.findMany({
        where: { organizationId, branchId },
        orderBy: { holidayDate: 'asc' },
      });
    },

    upsertHoliday(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        holidayDate: Date;
        name: string;
        isClosed: boolean;
        openTime: string | null;
        closeTime: string | null;
      },
    ) {
      return db.holidayException.upsert({
        where: {
          branchId_holidayDate: {
            branchId: data.branchId,
            holidayDate: data.holidayDate,
          },
        },
        update: {
          name: data.name,
          isClosed: data.isClosed,
          openTime: data.isClosed ? null : data.openTime,
          closeTime: data.isClosed ? null : data.closeTime,
        },
        create: data,
      });
    },

    deleteHoliday(db: DbClient, organizationId: string, branchId: string, holidayId: string) {
      return db.holidayException.deleteMany({
        where: { id: holidayId, organizationId, branchId },
      });
    },
  };
}
