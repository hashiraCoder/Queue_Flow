import type { StaffAvailabilityStatus } from '@queueflow/shared-types';
import type { DbClient } from '../../infrastructure/database/prisma.js';

export function createStaffRepository() {
  return {
    findBranch(db: DbClient, branchId: string) {
      return db.branch.findUnique({ where: { id: branchId } });
    },

    listByBranch(db: DbClient, organizationId: string, branchId: string) {
      return db.staffProfile.findMany({
        where: {
          organizationId,
          OR: [{ branchId }, { branchId: null }],
        },
        include: {
          serviceAssignments: { select: { serviceId: true } },
          schedules: { orderBy: { dayOfWeek: 'asc' } },
          assignedCounter: { select: { id: true, name: true } },
        },
        orderBy: [{ displayName: 'asc' }, { createdAt: 'asc' }],
      });
    },

    findById(db: DbClient, id: string) {
      return db.staffProfile.findUnique({
        where: { id },
        include: {
          serviceAssignments: { select: { serviceId: true } },
          schedules: { orderBy: { dayOfWeek: 'asc' } },
          assignedCounter: { select: { id: true, name: true } },
        },
      });
    },

    async lockStaffForUpdate(db: DbClient, staffId: string) {
      const rows = await db.$queryRaw<
        Array<{
          id: string;
          organization_id: string;
          branch_id: string | null;
          user_id: string | null;
          status: StaffAvailabilityStatus;
          assigned_counter_id: string | null;
          is_active: boolean;
        }>
      >`
        SELECT id, organization_id, branch_id, user_id, status, assigned_counter_id, is_active
        FROM staff_profiles
        WHERE id = ${staffId}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    async lockCounterForUpdate(db: DbClient, counterId: string) {
      const rows = await db.$queryRaw<
        Array<{
          id: string;
          organization_id: string;
          branch_id: string;
          name: string;
          is_active: boolean;
        }>
      >`
        SELECT id, organization_id, branch_id, name, is_active
        FROM counters
        WHERE id = ${counterId}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    findStaffByCounterId(db: DbClient, counterId: string, excludeStaffId?: string) {
      return db.staffProfile.findFirst({
        where: {
          assignedCounterId: counterId,
          isActive: true,
          ...(excludeStaffId ? { NOT: { id: excludeStaffId } } : {}),
        },
      });
    },

    findOrgMemberByUserId(db: DbClient, organizationId: string, userId: string) {
      return db.membership.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
      });
    },

    findByOrgUser(db: DbClient, organizationId: string, userId: string) {
      return db.staffProfile.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
      });
    },

    findBranchServicesByIds(
      db: DbClient,
      organizationId: string,
      branchId: string,
      serviceIds: string[],
    ) {
      return db.service.findMany({
        where: {
          organizationId,
          branchId,
          id: { in: serviceIds },
        },
      });
    },

    async create(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        userId: string | null;
        displayName: string;
        title: string | null;
        bio: string | null;
        photoUrl: string | null;
        publicVisible: boolean;
        serviceIds: string[];
      },
    ) {
      const created = await db.staffProfile.create({
        data: {
          organizationId: data.organizationId,
          branchId: data.branchId,
          userId: data.userId,
          displayName: data.displayName,
          title: data.title,
          bio: data.bio,
          photoUrl: data.photoUrl,
          publicVisible: data.publicVisible,
        },
      });
      if (data.serviceIds.length > 0) {
        await db.staffServiceAssignment.createMany({
          data: data.serviceIds.map((serviceId) => ({
            organizationId: data.organizationId,
            branchId: data.branchId,
            staffId: created.id,
            serviceId,
          })),
        });
      }
      const hydrated = await this.findById(db, created.id);
      if (!hydrated) {
        throw new Error('Failed to load created staff profile');
      }
      return hydrated;
    },

    async replaceServiceAssignments(
      db: DbClient,
      organizationId: string,
      branchId: string,
      staffId: string,
      serviceIds: string[],
    ) {
      await db.staffServiceAssignment.deleteMany({
        where: { organizationId, staffId },
      });
      if (serviceIds.length > 0) {
        await db.staffServiceAssignment.createMany({
          data: serviceIds.map((serviceId) => ({
            organizationId,
            branchId,
            staffId,
            serviceId,
          })),
        });
      }
    },

    async replaceSchedules(
      db: DbClient,
      organizationId: string,
      staffId: string,
      schedules: Array<{
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        isWorking: boolean;
      }>,
    ) {
      await db.staffSchedule.deleteMany({
        where: { organizationId, staffId },
      });
      await db.staffSchedule.createMany({
        data: schedules.map((s) => ({
          organizationId,
          staffId,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          isWorking: s.isWorking,
        })),
      });
      return db.staffSchedule.findMany({
        where: { organizationId, staffId },
        orderBy: { dayOfWeek: 'asc' },
      });
    },
  };
}
