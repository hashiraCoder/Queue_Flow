import {
  ERROR_CODES,
  ROLES,
  type StaffAvailabilityStatus,
  type StaffProfileDto,
  type StaffScheduleDto,
} from '@queueflow/shared-types';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { assertBranchResourceAccess, assertOrgRoles } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import { createStaffRepository } from './staff.repository.js';

function toScheduleDto(row: {
  id: string;
  staffId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isWorking: boolean;
}): StaffScheduleDto {
  return {
    id: row.id,
    staffId: row.staffId,
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    endTime: row.endTime,
    isWorking: row.isWorking,
  };
}

function toStaffDto(row: {
  id: string;
  organizationId: string;
  branchId: string | null;
  userId: string | null;
  displayName: string;
  title: string | null;
  bio: string | null;
  photoUrl: string | null;
  publicVisible: boolean;
  status: StaffAvailabilityStatus;
  assignedCounterId: string | null;
  assignedCounter: { id: string; name: string } | null;
  breakRequested: boolean;
  version: number;
  isActive: boolean;
  serviceAssignments: Array<{ serviceId: string }>;
  schedules?: Array<{
    id: string;
    staffId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isWorking: boolean;
  }>;
  createdAt: Date;
  updatedAt: Date;
}): StaffProfileDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    branchId: row.branchId,
    userId: row.userId,
    displayName: row.displayName,
    title: row.title,
    bio: row.bio,
    photoUrl: row.photoUrl,
    publicVisible: row.publicVisible,
    status: row.status,
    assignedCounterId: row.assignedCounterId,
    assignedCounterName: row.assignedCounter?.name ?? null,
    breakRequested: row.breakRequested,
    version: row.version,
    isActive: row.isActive,
    serviceIds: row.serviceAssignments.map((a) => a.serviceId),
    schedules: row.schedules ? row.schedules.map(toScheduleDto) : undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createStaffService(
  repo = createStaffRepository(),
  auditRepo = createAuditRepository(),
) {
  return {
    async listBranchStaff(
      auth: AuthContext | undefined,
      branchId: string,
    ): Promise<StaffProfileDto[]> {
      return runInTransaction(async (tx) => {
        const branch = await repo.findBranch(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);
        const rows = await repo.listByBranch(tx, branch.organizationId, branch.id);
        return rows.map(toStaffDto);
      });
    },

    async createStaff(
      auth: AuthContext | undefined,
      branchId: string,
      input: {
        displayName: string;
        title?: string;
        bio?: string;
        photoUrl?: string;
        publicVisible: boolean;
        userId?: string | null;
        serviceIds: string[];
      },
      requestId?: string,
    ): Promise<StaffProfileDto> {
      const uniqueServiceIds = [...new Set(input.serviceIds)];
      return runInTransaction(async (tx) => {
        const branch = await repo.findBranch(tx, branchId);
        if (!branch || !branch.isActive) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
        ]);

        if (uniqueServiceIds.length > 0) {
          const valid = await repo.findBranchServicesByIds(
            tx,
            branch.organizationId,
            branch.id,
            uniqueServiceIds,
          );
          if (valid.length !== uniqueServiceIds.length) {
            throw AppError.notFound('One or more assigned services do not belong to this branch');
          }
        }

        if (input.userId) {
          const member = await repo.findOrgMemberByUserId(tx, branch.organizationId, input.userId);
          if (!member || !member.isActive) {
            throw AppError.notFound('Linked user is not an active organization member');
          }
          const existingProfile = await repo.findByOrgUser(tx, branch.organizationId, input.userId);
          if (existingProfile) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'This user already has a staff profile in the organization',
            );
          }
        }

        const created = await repo.create(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          userId: input.userId ?? null,
          displayName: input.displayName,
          title: input.title ?? null,
          bio: input.bio ?? null,
          photoUrl: input.photoUrl ?? null,
          publicVisible: input.publicVisible,
          serviceIds: uniqueServiceIds,
        });

        await auditRepo.write(tx, {
          organizationId: branch.organizationId,
          branchId: branch.id,
          actorUserId: auth?.user?.id ?? null,
          action: 'staff.created',
          resourceType: 'staff_profile',
          resourceId: created.id,
          metadata: { displayName: created.displayName, serviceCount: uniqueServiceIds.length },
          requestId: requestId ?? null,
        });

        return toStaffDto(created);
      });
    },

    async updateStaff(
      auth: AuthContext | undefined,
      staffId: string,
      input: {
        displayName?: string;
        title?: string | null;
        bio?: string | null;
        photoUrl?: string | null;
        publicVisible?: boolean;
        branchId?: string | null;
        userId?: string | null;
        serviceIds?: string[];
        isActive?: boolean;
      },
      requestId?: string,
    ): Promise<StaffProfileDto> {
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, staffId);
        if (!existing) throw AppError.notFound('Staff profile not found');

        if (existing.branchId) {
          assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
            ROLES.ORGANIZATION_OWNER,
            ROLES.BRANCH_MANAGER,
          ]);
        } else {
          assertOrgRoles(auth, existing.organizationId, [ROLES.ORGANIZATION_OWNER]);
        }

        const targetBranchId = input.branchId !== undefined ? input.branchId : existing.branchId;

        if (input.userId && input.userId !== existing.userId) {
          const member = await repo.findOrgMemberByUserId(
            tx,
            existing.organizationId,
            input.userId,
          );
          if (!member || !member.isActive) {
            throw AppError.notFound('Linked user is not an active organization member');
          }
          const dup = await repo.findByOrgUser(tx, existing.organizationId, input.userId);
          if (dup && dup.id !== existing.id) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'This user already has another staff profile in the organization',
            );
          }
        }

        if (input.serviceIds !== undefined) {
          if (!targetBranchId) {
            throw AppError.badRequest('Assign staff to a branch before assigning branch services');
          }
          const uniqueIds = [...new Set(input.serviceIds)];
          if (uniqueIds.length > 0) {
            const valid = await repo.findBranchServicesByIds(
              tx,
              existing.organizationId,
              targetBranchId,
              uniqueIds,
            );
            if (valid.length !== uniqueIds.length) {
              throw AppError.notFound('One or more services do not belong to the staff branch');
            }
          }
          await repo.replaceServiceAssignments(
            tx,
            existing.organizationId,
            targetBranchId,
            existing.id,
            uniqueIds,
          );
        }

        await tx.staffProfile.update({
          where: { id: existing.id },
          data: {
            displayName: input.displayName,
            title: input.title,
            bio: input.bio,
            photoUrl: input.photoUrl,
            publicVisible: input.publicVisible,
            branchId: input.branchId,
            userId: input.userId,
            isActive: input.isActive,
            assignedCounterId: input.isActive === false ? null : undefined,
            version: { increment: 1 },
          },
        });

        const updated = await repo.findById(tx, existing.id);
        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: targetBranchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'staff.updated',
          resourceType: 'staff_profile',
          resourceId: existing.id,
          metadata: { changes: input },
          requestId: requestId ?? null,
        });
        return toStaffDto(updated!);
      });
    },

    async replaceSchedules(
      auth: AuthContext | undefined,
      staffId: string,
      schedules: Array<{
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        isWorking: boolean;
      }>,
      requestId?: string,
    ): Promise<StaffScheduleDto[]> {
      for (const s of schedules) {
        if (s.isWorking && s.startTime >= s.endTime) {
          throw AppError.badRequest(
            `Schedule startTime must precede endTime for day ${s.dayOfWeek}`,
          );
        }
      }
      return runInTransaction(async (tx) => {
        const existing = await repo.findById(tx, staffId);
        if (!existing) throw AppError.notFound('Staff profile not found');
        if (existing.branchId) {
          assertBranchResourceAccess(auth, existing.organizationId, existing.branchId, [
            ROLES.ORGANIZATION_OWNER,
            ROLES.BRANCH_MANAGER,
          ]);
        } else {
          assertOrgRoles(auth, existing.organizationId, [ROLES.ORGANIZATION_OWNER]);
        }

        const saved = await repo.replaceSchedules(
          tx,
          existing.organizationId,
          existing.id,
          schedules,
        );
        await auditRepo.write(tx, {
          organizationId: existing.organizationId,
          branchId: existing.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'staff.schedules_updated',
          resourceType: 'staff_profile',
          resourceId: existing.id,
          requestId: requestId ?? null,
        });
        return saved.map(toScheduleDto);
      });
    },

    async updateAvailability(
      auth: AuthContext | undefined,
      staffId: string,
      input: { status: StaffAvailabilityStatus; breakRequested?: boolean },
      requestId?: string,
    ): Promise<StaffProfileDto> {
      return runInTransaction(async (tx) => {
        const locked = await repo.lockStaffForUpdate(tx, staffId);
        if (!locked || !locked.is_active) throw AppError.notFound('Staff profile not found');

        const isSelf = Boolean(auth?.user?.id && locked.user_id === auth.user.id);
        if (!isSelf) {
          if (locked.branch_id) {
            assertBranchResourceAccess(auth, locked.organization_id, locked.branch_id, [
              ROLES.ORGANIZATION_OWNER,
              ROLES.BRANCH_MANAGER,
              ROLES.COUNTER_OPERATOR,
            ]);
          } else {
            assertOrgRoles(auth, locked.organization_id, [
              ROLES.ORGANIZATION_OWNER,
              ROLES.BRANCH_MANAGER,
            ]);
          }
        }

        await tx.staffProfile.update({
          where: { id: locked.id },
          data: {
            status: input.status,
            breakRequested: input.breakRequested ?? false,
            version: { increment: 1 },
          },
        });

        const updated = await repo.findById(tx, locked.id);
        await auditRepo.write(tx, {
          organizationId: locked.organization_id,
          branchId: locked.branch_id,
          actorUserId: auth?.user?.id ?? null,
          action: 'staff.availability_changed',
          resourceType: 'staff_profile',
          resourceId: locked.id,
          metadata: { status: input.status },
          requestId: requestId ?? null,
        });
        return toStaffDto(updated!);
      });
    },

    async assignCounter(
      auth: AuthContext | undefined,
      staffId: string,
      counterId: string | null,
      requestId?: string,
    ): Promise<StaffProfileDto> {
      return runInTransaction(async (tx) => {
        const lockedStaff = await repo.lockStaffForUpdate(tx, staffId);
        if (!lockedStaff || !lockedStaff.is_active) {
          throw AppError.notFound('Staff profile not found');
        }

        if (lockedStaff.branch_id) {
          assertBranchResourceAccess(auth, lockedStaff.organization_id, lockedStaff.branch_id, [
            ROLES.ORGANIZATION_OWNER,
            ROLES.BRANCH_MANAGER,
            ROLES.COUNTER_OPERATOR,
          ]);
        } else {
          assertOrgRoles(auth, lockedStaff.organization_id, [
            ROLES.ORGANIZATION_OWNER,
            ROLES.BRANCH_MANAGER,
          ]);
        }

        if (counterId) {
          const lockedCounter = await repo.lockCounterForUpdate(tx, counterId);
          if (!lockedCounter || !lockedCounter.is_active) {
            throw AppError.notFound('Counter / resource not found');
          }
          if (lockedCounter.organization_id !== lockedStaff.organization_id) {
            throw AppError.forbidden('Counter belongs to a different organization');
          }
          if (lockedStaff.branch_id && lockedCounter.branch_id !== lockedStaff.branch_id) {
            throw AppError.badRequest(
              'Staff member belongs to a different branch than this resource',
            );
          }

          const occupant = await repo.findStaffByCounterId(tx, counterId, lockedStaff.id);
          if (occupant) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              `${lockedCounter.name} is already assigned to ${occupant.displayName}`,
            );
          }

          if (lockedStaff.user_id) {
            await tx.counter.update({
              where: { id: lockedCounter.id },
              data: { assignedOperatorUserId: lockedStaff.user_id, version: { increment: 1 } },
            });
          }
        } else if (lockedStaff.assigned_counter_id && lockedStaff.user_id) {
          await tx.counter.updateMany({
            where: {
              id: lockedStaff.assigned_counter_id,
              assignedOperatorUserId: lockedStaff.user_id,
            },
            data: { assignedOperatorUserId: null },
          });
        }

        await tx.staffProfile.update({
          where: { id: lockedStaff.id },
          data: {
            assignedCounterId: counterId,
            version: { increment: 1 },
          },
        });

        const updated = await repo.findById(tx, lockedStaff.id);
        await auditRepo.write(tx, {
          organizationId: lockedStaff.organization_id,
          branchId: lockedStaff.branch_id,
          actorUserId: auth?.user?.id ?? null,
          action: 'staff.counter_assigned',
          resourceType: 'staff_profile',
          resourceId: lockedStaff.id,
          metadata: { counterId },
          requestId: requestId ?? null,
        });
        return toStaffDto(updated!);
      });
    },
  };
}
