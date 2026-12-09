import { randomBytes } from 'node:crypto';
import {
  APPOINTMENT_STATUS,
  BRANCH_OPERATIONAL_STATUS,
  ERROR_CODES,
  ORGANIZATION_STATUS,
  ROLES,
  TICKET_STATUS,
  VISIT_TYPES,
  type AppointmentDto,
  type AppointmentSlotDto,
} from '@queueflow/shared-types';
import type { Prisma } from '../../generated/prisma/client.js';
import { runInTransaction } from '../../infrastructure/database/prisma.js';
import type { AuthContext } from '../../middleware/auth.js';
import { AppError } from '../../shared/errors.js';
import { assertBranchResourceAccess } from '../../shared/tenant-access.js';
import { createAuditRepository } from '../audit/audit.repository.js';
import type { EtaScheduler } from '../estimation/estimation.service.js';
import { createOutboxRepository } from '../outbox/outbox.repository.js';
import { createQueuesRepository } from '../queues/queues.repository.js';
import { validateDynamicIntake } from '../services/intake-validator.js';
import { createTicketsRepository } from '../tickets/tickets.repository.js';
import { createAppointmentsRepository } from './appointments.repository.js';
import { computeAvailableSlots, getDayOfWeekForDateStr, zonedDateTimeToUtc } from './slots.js';

function actorOwnerKey(auth: AuthContext | undefined): {
  ownerUserId: string | null;
  ownerGuestSessionId: string | null;
  ownerKey: string;
} {
  if (!auth) throw AppError.unauthorized();
  if (auth.actorType === 'user' && auth.user) {
    return {
      ownerUserId: auth.user.id,
      ownerGuestSessionId: null,
      ownerKey: `user:${auth.user.id}`,
    };
  }
  if (auth.actorType === 'guest' && auth.guest) {
    return {
      ownerUserId: null,
      ownerGuestSessionId: auth.guest.id,
      ownerKey: `guest:${auth.guest.id}`,
    };
  }
  throw AppError.unauthorized();
}

function generateBookingCode(): string {
  return `APT-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export function toAppointmentDto(row: {
  id: string;
  organizationId: string;
  branchId: string;
  serviceId: string;
  staffId: string | null;
  bookingCode: string;
  customerDisplayName: string | null;
  intakeData: unknown;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentDto['status'];
  ticketId: string | null;
  notes: string | null;
  version: number;
  checkedInAt: Date | null;
  cancelledAt: Date | null;
  completedAt: Date | null;
  noShowAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  organization: { name: string };
  branch: { name: string; slug: string };
  service: { name: string; code: string };
  staff: { displayName: string } | null;
}): AppointmentDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    branchId: row.branchId,
    serviceId: row.serviceId,
    staffId: row.staffId,
    staffName: row.staff?.displayName ?? null,
    organizationName: row.organization.name,
    branchName: row.branch.name,
    branchSlug: row.branch.slug,
    serviceName: row.service.name,
    serviceCode: row.service.code,
    bookingCode: row.bookingCode,
    customerDisplayName: row.customerDisplayName,
    intakeData:
      row.intakeData && typeof row.intakeData === 'object'
        ? (row.intakeData as Record<string, unknown>)
        : null,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    ticketId: row.ticketId,
    notes: row.notes,
    version: row.version,
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    noShowAt: row.noShowAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createAppointmentsService(
  deps: {
    repo?: ReturnType<typeof createAppointmentsRepository>;
    queuesRepo?: ReturnType<typeof createQueuesRepository>;
    ticketsRepo?: ReturnType<typeof createTicketsRepository>;
    outboxRepo?: ReturnType<typeof createOutboxRepository>;
    auditRepo?: ReturnType<typeof createAuditRepository>;
    onOutboxCommitted?: () => void;
    getEtaScheduler?: () => EtaScheduler | undefined;
  } = {},
) {
  const repo = deps.repo ?? createAppointmentsRepository();
  const queuesRepo = deps.queuesRepo ?? createQueuesRepository();
  const ticketsRepo = deps.ticketsRepo ?? createTicketsRepository();
  const outboxRepo = deps.outboxRepo ?? createOutboxRepository();
  const auditRepo = deps.auditRepo ?? createAuditRepository();

  function assertActorCanManageAppointment(
    auth: AuthContext | undefined,
    appointment: { organizationId: string; branchId: string; ownerKey: string },
  ) {
    if (!auth) throw AppError.unauthorized();
    if (auth.actorType === 'user' && auth.user) {
      if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) return true;
      const membership = auth.user.memberships.find(
        (m) => m.organizationId === appointment.organizationId,
      );
      if (membership && (!membership.branchId || membership.branchId === appointment.branchId)) {
        return true;
      }
      if (`user:${auth.user.id}` === appointment.ownerKey) return true;
    } else if (auth.actorType === 'guest' && auth.guest) {
      if (`guest:${auth.guest.id}` === appointment.ownerKey) return true;
    }
    throw AppError.forbidden('You do not have access to this appointment');
  }

  return {
    async listAvailableSlots(params: {
      branchSlug: string;
      serviceId: string;
      dateStr: string;
      staffId?: string;
    }): Promise<AppointmentSlotDto[]> {
      return runInTransaction(async (tx) => {
        const svc = await repo.findServiceForBooking(tx, params.serviceId);
        if (
          !svc ||
          !svc.isActive ||
          !svc.appointmentsEnabled ||
          svc.branch.slug !== params.branchSlug ||
          !svc.branch.isActive ||
          !svc.branch.organization.isActive
        ) {
          throw AppError.notFound('Bookable service not found');
        }
        if (
          svc.branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.CLOSED ||
          svc.branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.TEMPORARILY_UNAVAILABLE
        ) {
          return [];
        }

        const holidayDate = new Date(`${params.dateStr}T00:00:00.000Z`);
        const holiday = await repo.findHolidayForDate(tx, svc.branch.id, holidayDate);

        const dayStart = zonedDateTimeToUtc(params.dateStr, 0, svc.branch.timezone);
        const dayEnd = new Date(dayStart.getTime() + 26 * 3600_000);
        const existingBookings = await repo.listActiveBookingsInWindow(
          tx,
          svc.branch.id,
          dayStart,
          dayEnd,
        );

        const eligibleStaff = svc.staffAssignments
          .map((a) => a.staff)
          .filter((st) => st.isActive)
          .map((st) => ({
            staffId: st.id,
            schedules: st.schedules,
          }));

        return computeAvailableSlots({
          dateStr: params.dateStr,
          timeZone: svc.branch.timezone,
          durationSeconds: svc.defaultDurationSeconds,
          branchHours: svc.branch.weeklyHours,
          holiday: holiday
            ? {
                holidayDate: params.dateStr,
                isClosed: holiday.isClosed,
                openTime: holiday.openTime,
                closeTime: holiday.closeTime,
              }
            : null,
          eligibleStaff,
          requestedStaffId: params.staffId,
          existingBookings,
        });
      });
    },

    async createAppointment(
      auth: AuthContext | undefined,
      input: {
        serviceId: string;
        staffId?: string;
        startsAt: string;
        customerDisplayName?: string;
        notes?: string;
        intakeData?: Record<string, string | boolean>;
      },
      requestId?: string,
    ): Promise<AppointmentDto> {
      const owner = actorOwnerKey(auth);
      const startsAt = new Date(input.startsAt);
      if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
        throw AppError.badRequest('Appointment time must be in the future');
      }

      return runInTransaction(async (tx) => {
        const svc = await repo.findServiceForBooking(tx, input.serviceId);
        if (!svc || !svc.isActive || !svc.appointmentsEnabled) {
          throw AppError.notFound('Appointments are not enabled for this service');
        }
        if (
          !svc.branch.isActive ||
          !svc.branch.organization.isActive ||
          svc.branch.organization.status !== ORGANIZATION_STATUS.ACTIVE
        ) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'This location is not accepting bookings right now',
          );
        }
        if (
          svc.branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.CLOSED ||
          svc.branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.TEMPORARILY_UNAVAILABLE
        ) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            svc.branch.temporaryClosureReason || 'Location is currently closed for bookings',
          );
        }

        const validatedIntake = validateDynamicIntake(
          svc.intakeFields.map((f) => ({
            key: f.key,
            label: f.label,
            fieldType: f.fieldType,
            required: f.required,
            options: Array.isArray(f.optionsJson) ? (f.optionsJson as string[]) : [],
            isActive: f.isActive,
          })),
          input.intakeData,
        );

        const durationMinutes = Math.max(
          10,
          Math.min(240, Math.ceil(svc.defaultDurationSeconds / 60)),
        );
        const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);

        // Compute branch date string in branch timezone for hours/holiday checks
        const localDateStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: svc.branch.timezone || 'UTC',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(startsAt);
        const holiday = await repo.findHolidayForDate(
          tx,
          svc.branch.id,
          new Date(`${localDateStr}T00:00:00.000Z`),
        );
        if (holiday?.isClosed) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            `Location closed on ${localDateStr} (${holiday.name})`,
          );
        }

        const dayOfWeek = getDayOfWeekForDateStr(localDateStr);
        const dayRule = svc.branch.weeklyHours.find((h) => h.dayOfWeek === dayOfWeek);
        if (!holiday && dayRule?.isClosed) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'Location is closed on this day of week',
          );
        }

        const eligibleStaffIds = svc.staffAssignments
          .filter((a) => a.staff.isActive)
          .map((a) => a.staffId);

        let chosenStaffId: string | null = input.staffId ?? null;
        if (chosenStaffId) {
          if (!eligibleStaffIds.includes(chosenStaffId)) {
            throw AppError.badRequest('Selected specialist is not assigned to this service');
          }
          await repo.lockStaffForUpdate(tx, chosenStaffId);
          const conflict = await repo.findConflictingStaffAppointment(
            tx,
            chosenStaffId,
            startsAt,
            endsAt,
          );
          if (conflict) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'This time slot was just booked for the selected specialist. Please pick another time.',
            );
          }
        } else if (eligibleStaffIds.length > 0) {
          // Lock branch to pick first free eligible staff atomically
          await repo.lockBranchForUpdate(tx, svc.branch.id);
          for (const stId of eligibleStaffIds) {
            const busy = await repo.findConflictingStaffAppointment(tx, stId, startsAt, endsAt);
            if (!busy) {
              chosenStaffId = stId;
              break;
            }
          }
          if (!chosenStaffId) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'All specialists are already booked for this time slot.',
            );
          }
        } else {
          await repo.lockBranchForUpdate(tx, svc.branch.id);
          const existingCount = await repo.countConflictingServiceAppointments(
            tx,
            svc.id,
            startsAt,
            endsAt,
          );
          if (existingCount > 0) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'This appointment slot is already reserved.',
            );
          }
        }

        const created = await repo.createAppointment(tx, {
          organizationId: svc.organizationId,
          branchId: svc.branchId,
          serviceId: svc.id,
          staffId: chosenStaffId,
          ownerUserId: owner.ownerUserId,
          ownerGuestSessionId: owner.ownerGuestSessionId,
          ownerKey: owner.ownerKey,
          bookingCode: generateBookingCode(),
          customerDisplayName: input.customerDisplayName ?? null,
          intakeData:
            validatedIntake && Object.keys(validatedIntake).length > 0
              ? (validatedIntake as Prisma.InputJsonValue)
              : undefined,
          startsAt,
          endsAt,
          notes: input.notes ?? null,
        });

        await auditRepo.write(tx, {
          organizationId: created.organizationId,
          branchId: created.branchId,
          actorUserId: owner.ownerUserId,
          action: 'appointment.booked',
          resourceType: 'appointment',
          resourceId: created.id,
          metadata: {
            bookingCode: created.bookingCode,
            serviceId: created.serviceId,
            staffId: created.staffId,
            startsAt: created.startsAt.toISOString(),
          },
          requestId: requestId ?? null,
        });

        return toAppointmentDto(created);
      });
    },

    async listMyAppointments(auth: AuthContext | undefined): Promise<AppointmentDto[]> {
      const owner = actorOwnerKey(auth);
      const rows = await runInTransaction((tx) => repo.listByOwnerKey(tx, owner.ownerKey));
      return rows.map(toAppointmentDto);
    },

    async listBranchAppointments(
      auth: AuthContext | undefined,
      branchId: string,
      dateStr?: string,
    ): Promise<AppointmentDto[]> {
      return runInTransaction(async (tx) => {
        const branch = await repo.findBranchById(tx, branchId);
        if (!branch) throw AppError.notFound('Branch not found');
        assertBranchResourceAccess(auth, branch.organizationId, branch.id, [
          ROLES.ORGANIZATION_OWNER,
          ROLES.BRANCH_MANAGER,
          ROLES.COUNTER_OPERATOR,
        ]);

        let dateRange: { start: Date; end: Date } | undefined;
        if (dateStr) {
          const start = zonedDateTimeToUtc(dateStr, 0, branch.timezone);
          dateRange = { start, end: new Date(start.getTime() + 24 * 3600_000) };
        }
        const rows = await repo.listByBranch(tx, branch.organizationId, branch.id, dateRange);
        return rows.map(toAppointmentDto);
      });
    },

    async cancelAppointment(
      auth: AuthContext | undefined,
      appointmentId: string,
      input: { expectedVersion?: number; reason?: string },
      requestId?: string,
    ): Promise<AppointmentDto> {
      return runInTransaction(async (tx) => {
        const locked = await repo.lockAppointmentForUpdate(tx, appointmentId);
        if (!locked) throw AppError.notFound('Appointment not found');

        assertActorCanManageAppointment(auth, {
          organizationId: locked.organization_id,
          branchId: locked.branch_id,
          ownerKey: locked.owner_key,
        });

        if (input.expectedVersion !== undefined && locked.version !== input.expectedVersion) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'Appointment was modified concurrently. Please refresh.',
          );
        }
        if (locked.status !== APPOINTMENT_STATUS.BOOKED) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            `Cannot cancel an appointment in status ${locked.status}`,
          );
        }

        const updated = await tx.appointment.update({
          where: { id: locked.id },
          data: {
            status: APPOINTMENT_STATUS.CANCELLED,
            cancelledAt: new Date(),
            notes: input.reason ?? locked.notes,
            version: { increment: 1 },
          },
          include: {
            organization: { select: { name: true } },
            branch: { select: { name: true, slug: true } },
            service: { select: { name: true, code: true } },
            staff: { select: { displayName: true } },
          },
        });

        await auditRepo.write(tx, {
          organizationId: updated.organizationId,
          branchId: updated.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'appointment.cancelled',
          resourceType: 'appointment',
          resourceId: updated.id,
          metadata: { reason: input.reason ?? null },
          requestId: requestId ?? null,
        });

        return toAppointmentDto(updated);
      });
    },

    async rescheduleAppointment(
      auth: AuthContext | undefined,
      appointmentId: string,
      input: { startsAt: string; staffId?: string; expectedVersion?: number },
      requestId?: string,
    ): Promise<AppointmentDto> {
      const nextStartsAt = new Date(input.startsAt);
      if (Number.isNaN(nextStartsAt.getTime()) || nextStartsAt.getTime() <= Date.now()) {
        throw AppError.badRequest('Rescheduled start time must be in the future');
      }

      return runInTransaction(async (tx) => {
        const locked = await repo.lockAppointmentForUpdate(tx, appointmentId);
        if (!locked) throw AppError.notFound('Appointment not found');

        assertActorCanManageAppointment(auth, {
          organizationId: locked.organization_id,
          branchId: locked.branch_id,
          ownerKey: locked.owner_key,
        });

        if (input.expectedVersion !== undefined && locked.version !== input.expectedVersion) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'Appointment was modified concurrently. Please refresh.',
          );
        }
        if (locked.status !== APPOINTMENT_STATUS.BOOKED) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            `Only booked appointments can be rescheduled (current: ${locked.status})`,
          );
        }

        const svc = await repo.findServiceForBooking(tx, locked.service_id);
        if (!svc) throw AppError.notFound('Service not found');

        const durationMinutes = Math.max(
          10,
          Math.min(240, Math.ceil(svc.defaultDurationSeconds / 60)),
        );
        const nextEndsAt = new Date(nextStartsAt.getTime() + durationMinutes * 60_000);
        const nextStaffId = input.staffId ?? locked.staff_id;

        if (nextStaffId) {
          await repo.lockStaffForUpdate(tx, nextStaffId);
          const conflict = await repo.findConflictingStaffAppointment(
            tx,
            nextStaffId,
            nextStartsAt,
            nextEndsAt,
            locked.id,
          );
          if (conflict) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'Selected reschedule time conflicts with another booking.',
            );
          }
        } else {
          await repo.lockBranchForUpdate(tx, locked.branch_id);
          const count = await repo.countConflictingServiceAppointments(
            tx,
            locked.service_id,
            nextStartsAt,
            nextEndsAt,
            locked.id,
          );
          if (count > 0) {
            throw AppError.conflict(
              ERROR_CODES.CONFLICT_RESOURCE_EXISTS,
              'Selected reschedule time is already reserved.',
            );
          }
        }

        const updated = await tx.appointment.update({
          where: { id: locked.id },
          data: {
            startsAt: nextStartsAt,
            endsAt: nextEndsAt,
            staffId: nextStaffId,
            version: { increment: 1 },
          },
          include: {
            organization: { select: { name: true } },
            branch: { select: { name: true, slug: true } },
            service: { select: { name: true, code: true } },
            staff: { select: { displayName: true } },
          },
        });

        await auditRepo.write(tx, {
          organizationId: updated.organizationId,
          branchId: updated.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'appointment.rescheduled',
          resourceType: 'appointment',
          resourceId: updated.id,
          metadata: { startsAt: updated.startsAt.toISOString(), staffId: updated.staffId },
          requestId: requestId ?? null,
        });

        return toAppointmentDto(updated);
      });
    },

    async checkInAppointment(
      auth: AuthContext | undefined,
      appointmentId: string,
      requestId?: string,
    ) {
      const result = await runInTransaction(async (tx) => {
        const locked = await repo.lockAppointmentForUpdate(tx, appointmentId);
        if (!locked) throw AppError.notFound('Appointment not found');

        assertActorCanManageAppointment(auth, {
          organizationId: locked.organization_id,
          branchId: locked.branch_id,
          ownerKey: locked.owner_key,
        });

        if (locked.status !== APPOINTMENT_STATUS.BOOKED) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            `Appointment is already ${locked.status.toLowerCase()}`,
          );
        }

        const openQueue = await repo.findOpenQueueForService(
          tx,
          locked.organization_id,
          locked.branch_id,
          locked.service_id,
        );
        if (!openQueue) {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'No OPEN queue is currently running for this service to check into.',
          );
        }

        const svc = await repo.findServiceForBooking(tx, locked.service_id);
        if (!svc) throw AppError.notFound('Service not found');

        const lockedQueue = await queuesRepo.lockQueueForUpdate(tx, openQueue.id);
        if (!lockedQueue || lockedQueue.status !== 'OPEN') {
          throw AppError.conflict(
            ERROR_CODES.CONFLICT_STATE_TRANSITION,
            'Service queue is not open right now.',
          );
        }

        const tokenNumber = lockedQueue.next_token_number;
        const arrivalSequence = lockedQueue.next_arrival_sequence;
        const displayToken = `${svc.code}-${String(tokenNumber).padStart(3, '0')}`;

        await queuesRepo.allocateSequenceAndBumpVersion(tx, lockedQueue.id);

        const createdTicket = await queuesRepo.createTicket(tx, {
          organizationId: locked.organization_id,
          branchId: locked.branch_id,
          queueId: lockedQueue.id,
          serviceId: locked.service_id,
          tokenNumber,
          displayToken,
          arrivalSequence,
          visitType: VISIT_TYPES.APPOINTMENT,
          customerDisplayName: locked.customer_display_name,
          intakeData:
            locked.intake_data !== null && locked.intake_data !== undefined
              ? (locked.intake_data as Prisma.InputJsonValue)
              : undefined,
          preferredStaffId: locked.staff_id,
          ownerUserId: locked.owner_user_id,
          ownerGuestSessionId: locked.owner_guest_session_id,
          ownerKey: locked.owner_key,
          enforceOneActivePerCustomer: false,
        });

        await ticketsRepo.createTicketEvent(tx, {
          organizationId: createdTicket.organizationId,
          ticketId: createdTicket.id,
          fromStatus: null,
          toStatus: TICKET_STATUS.WAITING,
          actorType: auth?.actorType ?? 'user',
          actorId: auth?.user?.id ?? auth?.guest?.id ?? null,
          callGeneration: 0,
          reason: 'Appointment checked in',
        });

        const updatedAppointment = await tx.appointment.update({
          where: { id: locked.id },
          data: {
            status: APPOINTMENT_STATUS.CHECKED_IN,
            ticketId: createdTicket.id,
            checkedInAt: new Date(),
            version: { increment: 1 },
          },
          include: {
            organization: { select: { name: true } },
            branch: { select: { name: true, slug: true } },
            service: { select: { name: true, code: true } },
            staff: { select: { displayName: true } },
          },
        });

        await outboxRepo.enqueue(tx, {
          organizationId: createdTicket.organizationId,
          branchId: createdTicket.branchId,
          queueId: createdTicket.queueId,
          ticketId: createdTicket.id,
          eventType: 'ticket.created',
          aggregateType: 'ticket',
          aggregateId: createdTicket.id,
          entityVersion: createdTicket.version,
          rooms: [
            `queue:${createdTicket.queueId}`,
            `branch:${createdTicket.branchId}`,
            `display:${svc.branch.slug}`,
          ],
          payload: {
            ticketId: createdTicket.id,
            displayToken: createdTicket.displayToken,
            queueId: createdTicket.queueId,
            visitType: VISIT_TYPES.APPOINTMENT,
          },
        });

        await auditRepo.write(tx, {
          organizationId: updatedAppointment.organizationId,
          branchId: updatedAppointment.branchId,
          actorUserId: auth?.user?.id ?? null,
          action: 'appointment.checked_in',
          resourceType: 'appointment',
          resourceId: updatedAppointment.id,
          metadata: { ticketId: createdTicket.id, displayToken: createdTicket.displayToken },
          requestId: requestId ?? null,
        });

        return {
          appointment: toAppointmentDto(updatedAppointment),
          ticketId: createdTicket.id,
          displayToken: createdTicket.displayToken,
          queueId: createdTicket.queueId,
        };
      });

      deps.onOutboxCommitted?.();
      deps.getEtaScheduler?.()?.scheduleQueue(result.queueId);
      return result;
    },
  };
}
