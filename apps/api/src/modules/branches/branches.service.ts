import {
  ERROR_CODES,
  ROLES,
  type BranchDto,
  type BranchOperatingHoursDto,
  type BranchOperationalStatus,
  type HolidayExceptionDto,
} from '@queueflow/shared-types';
import { Prisma } from '../../generated/prisma/client.js';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import {
  assertBranchResourceAccess,
  assertOrgMembership,
  assertOrgRoles,
  isValidIanaTimezone,
} from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import { createBranchesRepository } from './branches.repository.js';

function toHoursDto(row: {
  id: string;
  branchId: string;
  dayOfWeek: number;
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
}): BranchOperatingHoursDto {
  return {
    id: row.id,
    branchId: row.branchId,
    dayOfWeek: row.dayOfWeek,
    openTime: row.openTime,
    closeTime: row.closeTime,
    isClosed: row.isClosed,
  };
}

function toHolidayDto(row: {
  id: string;
  organizationId: string;
  branchId: string;
  holidayDate: Date;
  name: string;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}): HolidayExceptionDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    branchId: row.branchId,
    holidayDate: row.holidayDate.toISOString().slice(0, 10),
    name: row.name,
    isClosed: row.isClosed,
    openTime: row.openTime,
    closeTime: row.closeTime,
  };
}

function toBranchDto(row: {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  timezone: string;
  address: string | null;
  contactPhone: string | null;
  customerInstructions: string | null;
  operationalStatus: BranchOperationalStatus;
  temporaryClosureReason: string | null;
  reopensAt: Date | null;
  operatingHours: unknown;
  weeklyHours?: Array<{
    id: string;
    branchId: string;
    dayOfWeek: number;
    openTime: string | null;
    closeTime: string | null;
    isClosed: boolean;
  }>;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): BranchDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    slug: row.slug,
    name: row.name,
    timezone: row.timezone,
    address: row.address,
    contactPhone: row.contactPhone,
    customerInstructions: row.customerInstructions,
    operationalStatus: row.operationalStatus,
    temporaryClosureReason: row.temporaryClosureReason,
    reopensAt: row.reopensAt?.toISOString() ?? null,
    operatingHours: (row.operatingHours as Record<string, unknown> | null) ?? null,
    weeklyHours: row.weeklyHours ? row.weeklyHours.map(toHoursDto) : undefined,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createBranchesService(
  repo = createBranchesRepository(),
  auditRepo = createAuditRepository(),
) {
  return {
    async listBranches(
      auth: AuthContext | undefined,
      organizationId: string,
    ): Promise<BranchDto[]> {
      const access = assertOrgMembership(auth, organizationId);
      const rows = await runInTransaction((tx) =>
        repo.listByOrganization(tx, organizationId, access.branchId),
      );
      return rows.map(toBranchDto);
    },

    async createBranch(
      auth: AuthContext | undefined,
      organizationId: string,
      input: {
        name: string;
        slug: string;
        timezone: string;
        address?: string;
        contactPhone?: string;
        customerInstructions?: string;
        operationalStatus?: BranchOperationalStatus;
        operatingHours?: Record<string, unknown>;
      },
      requestId?: string,
    ): Promise<BranchDto> {
      assertOrgRoles(auth, organizationId, [ROLES.ORGANIZATION_OWNER]);
      if (!isValidIanaTimezone(input.timezone)) {
        throw AppError.badRequest('Invalid IANA timezone');
      }

      const slugLower = input.slug.toLowerCase();
      return runInTransaction(async (tx) => {
        const existing = await repo.findBySlug(tx, slugLower);
        if (existing) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
            'Branch slug is already in use',
          );
        }

        const created = await repo.create(tx, {
          organizationId,
          slug: slugLower,
          name: input.name,
          timezone: input.timezone,
          address: input.address ?? null,
          contactPhone: input.contactPhone ?? null,
          customerInstructions: input.customerInstructions ?? null,
          operationalStatus: input.operationalStatus ?? 'OPEN',
          operatingHours: input.operatingHours as Prisma.InputJsonValue | undefined,
        });

        await auditRepo.write(tx, {
          organizationId,
          branchId: created.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'branch.created',
          resourceType: 'branch',
          resourceId: created.id,
          metadata: { slug: created.slug, timezone: created.timezone },
          requestId: requestId ?? null,
        });

        return toBranchDto(created);
      });
    },

    async getBranch(auth: AuthContext | undefined, branchId: string): Promise<BranchDto> {
      const branch = await runInTransaction((tx) => repo.findById(tx, branchId));
      if (!branch) {
        throw AppError.notFound('Branch not found');
      }
      assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
        ROLES.ORGANIZATION_OWNER,
        ROLES.BRANCH_MANAGER,
        ROLES.COUNTER_OPERATOR,
      ]);
      return toBranchDto(branch);
    },

    async updateBranch(
      auth: AuthContext | undefined,
      branchId: string,
      input: {
        name?: string;
        timezone?: string;
        address?: string | null;
        contactPhone?: string | null;
        customerInstructions?: string | null;
        operationalStatus?: BranchOperationalStatus;
        temporaryClosureReason?: string | null;
        reopensAt?: string | null;
        operatingHours?: Record<string, unknown> | null;
        isActive?: boolean;
      },
      requestId?: string,
    ): Promise<BranchDto> {
      if (input.timezone && !isValidIanaTimezone(input.timezone)) {
        throw AppError.badRequest('Invalid IANA timezone');
      }

      return runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch) {
          throw AppError.notFound('Branch not found');
        }
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const operatingHoursValue =
          input.operatingHours === undefined
            ? undefined
            : input.operatingHours === null
              ? Prisma.JsonNull
              : (input.operatingHours as Prisma.InputJsonValue);

        await repo.update(tx, branch.id, branch.organizationId, {
          name: input.name,
          timezone: input.timezone,
          address: input.address,
          contactPhone: input.contactPhone,
          customerInstructions: input.customerInstructions,
          operationalStatus: input.operationalStatus,
          temporaryClosureReason: input.temporaryClosureReason,
          reopensAt:
            input.reopensAt === undefined
              ? undefined
              : input.reopensAt === null
                ? null
                : new Date(input.reopensAt),
          operatingHours: operatingHoursValue,
          isActive: input.isActive,
        });

        const updated = await repo.findById(tx, branch.id);
        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'branch.updated',
          resourceType: 'branch',
          resourceId: branch.id,
          metadata: { changes: input },
          requestId: requestId ?? null,
        });
        return toBranchDto(updated!);
      });
    },

    async deactivateBranch(
      auth: AuthContext | undefined,
      branchId: string,
      requestId?: string,
    ): Promise<void> {
      await runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch || !branch.isActive) {
          throw AppError.notFound('Branch not found');
        }
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
        ]);

        await repo.update(tx, branch.id, branch.organizationId, {
          isActive: false,
          operationalStatus: 'CLOSED',
        });
        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'branch.deactivated',
          resourceType: 'branch',
          resourceId: branch.id,
          requestId: requestId ?? null,
        });
      });
    },

    async getWeeklyHours(
      auth: AuthContext | undefined,
      branchId: string,
    ): Promise<BranchOperatingHoursDto[]> {
      return runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);
        const rows = await repo.listWeeklyHours(tx, branch.organizationId, branch.id);
        return rows.map(toHoursDto);
      });
    },

    async upsertWeeklyHours(
      auth: AuthContext | undefined,
      branchId: string,
      days: Array<{
        dayOfWeek: number;
        openTime: string | null;
        closeTime: string | null;
        isClosed: boolean;
      }>,
      requestId?: string,
    ): Promise<BranchOperatingHoursDto[]> {
      for (const day of days) {
        if (!day.isClosed && (!day.openTime || !day.closeTime || day.openTime >= day.closeTime)) {
          throw AppError.badRequest(
            `Invalid open/close time for day ${day.dayOfWeek}: openTime must precede closeTime`,
          );
        }
      }
      return runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        const saved = await repo.replaceWeeklyHours(tx, branch.organizationId, branch.id, days);
        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'branch.hours_updated',
          resourceType: 'branch',
          resourceId: branch.id,
          metadata: { daysCount: days.length },
          requestId: requestId ?? null,
        });
        return saved.map(toHoursDto);
      });
    },

    async listHolidays(
      auth: AuthContext | undefined,
      branchId: string,
    ): Promise<HolidayExceptionDto[]> {
      return runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);
        const rows = await repo.listHolidays(tx, branch.organizationId, branch.id);
        return rows.map(toHolidayDto);
      });
    },

    async upsertHoliday(
      auth: AuthContext | undefined,
      branchId: string,
      input: {
        holidayDate: string;
        name: string;
        isClosed: boolean;
        openTime?: string | null;
        closeTime?: string | null;
      },
      requestId?: string,
    ): Promise<HolidayExceptionDto> {
      if (
        !input.isClosed &&
        (!input.openTime || !input.closeTime || input.openTime >= input.closeTime)
      ) {
        throw AppError.badRequest('Special hours require openTime < closeTime');
      }
      return runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);
        const row = await repo.upsertHoliday(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          holidayDate: new Date(`${input.holidayDate}T00:00:00Z`),
          name: input.name,
          isClosed: input.isClosed,
          openTime: input.openTime ?? null,
          closeTime: input.closeTime ?? null,
        });
        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'branch.holiday_upserted',
          resourceType: 'holiday',
          resourceId: row.id,
          metadata: { holidayDate: input.holidayDate, name: input.name, isClosed: input.isClosed },
          requestId: requestId ?? null,
        });
        return toHolidayDto(row);
      });
    },

    async deleteHoliday(
      auth: AuthContext | undefined,
      branchId: string,
      holidayId: string,
      requestId?: string,
    ): Promise<void> {
      await runInTransaction(async (tx) => {
        const branch = await repo.findById(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);
        const res = await repo.deleteHoliday(tx, branch.organizationId, branch.id, holidayId);
        if (res.count === 0) throw AppError.notFound('Holiday not found');
        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'branch.holiday_deleted',
          resourceType: 'holiday',
          resourceId: holidayId,
          requestId: requestId ?? null,
        });
      });
    },
  };
}
