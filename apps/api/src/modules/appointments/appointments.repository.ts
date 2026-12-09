import type { AppointmentStatus, Prisma } from '../../generated/prisma/client.js';
import type { DbClient } from '../../infrastructure/database/prisma.js';

const APPOINTMENT_INCLUDE = {
  organization: { select: { name: true } },
  branch: { select: { name: true, slug: true } },
  service: { select: { name: true, code: true } },
  staff: { select: { displayName: true } },
} as const;

export function createAppointmentsRepository() {
  return {
    findBranchBySlug(db: DbClient, slug: string) {
      return db.branch.findUnique({
        where: { slug },
        include: {
          organization: true,
          weeklyHours: { orderBy: { dayOfWeek: 'asc' } },
        },
      });
    },

    findBranchById(db: DbClient, branchId: string) {
      return db.branch.findUnique({
        where: { id: branchId },
        include: { organization: true },
      });
    },

    findServiceForBooking(db: DbClient, serviceId: string) {
      return db.service.findUnique({
        where: { id: serviceId },
        include: {
          branch: {
            include: {
              organization: true,
              weeklyHours: { orderBy: { dayOfWeek: 'asc' } },
            },
          },
          intakeFields: {
            where: { isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
          staffAssignments: {
            include: {
              staff: {
                include: { schedules: { orderBy: { dayOfWeek: 'asc' } } },
              },
            },
          },
        },
      });
    },

    findHolidayForDate(db: DbClient, branchId: string, holidayDate: Date) {
      return db.holidayException.findUnique({
        where: { branchId_holidayDate: { branchId, holidayDate } },
      });
    },

    listActiveBookingsInWindow(db: DbClient, branchId: string, windowStart: Date, windowEnd: Date) {
      return db.appointment.findMany({
        where: {
          branchId,
          status: { in: ['BOOKED', 'CHECKED_IN'] },
          startsAt: { lt: windowEnd },
          endsAt: { gt: windowStart },
        },
        select: {
          id: true,
          staffId: true,
          startsAt: true,
          endsAt: true,
        },
      });
    },

    async lockStaffForUpdate(db: DbClient, staffId: string) {
      const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM staff_profiles WHERE id = ${staffId}::uuid FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    async lockBranchForUpdate(db: DbClient, branchId: string) {
      const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM branches WHERE id = ${branchId}::uuid FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    findConflictingStaffAppointment(
      db: DbClient,
      staffId: string,
      startsAt: Date,
      endsAt: Date,
      excludeAppointmentId?: string,
    ) {
      return db.appointment.findFirst({
        where: {
          staffId,
          status: { in: ['BOOKED', 'CHECKED_IN'] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
          ...(excludeAppointmentId ? { NOT: { id: excludeAppointmentId } } : {}),
        },
      });
    },

    countConflictingServiceAppointments(
      db: DbClient,
      serviceId: string,
      startsAt: Date,
      endsAt: Date,
      excludeAppointmentId?: string,
    ) {
      return db.appointment.count({
        where: {
          serviceId,
          staffId: null,
          status: { in: ['BOOKED', 'CHECKED_IN'] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
          ...(excludeAppointmentId ? { NOT: { id: excludeAppointmentId } } : {}),
        },
      });
    },

    createAppointment(
      db: DbClient,
      data: {
        organizationId: string;
        branchId: string;
        serviceId: string;
        staffId: string | null;
        ownerUserId: string | null;
        ownerGuestSessionId: string | null;
        ownerKey: string;
        bookingCode: string;
        customerDisplayName: string | null;
        intakeData: Prisma.InputJsonValue | undefined;
        startsAt: Date;
        endsAt: Date;
        notes: string | null;
      },
    ) {
      return db.appointment.create({
        data,
        include: APPOINTMENT_INCLUDE,
      });
    },

    findById(db: DbClient, id: string) {
      return db.appointment.findUnique({
        where: { id },
        include: APPOINTMENT_INCLUDE,
      });
    },

    async lockAppointmentForUpdate(db: DbClient, id: string) {
      const rows = await db.$queryRaw<
        Array<{
          id: string;
          organization_id: string;
          branch_id: string;
          service_id: string;
          staff_id: string | null;
          owner_user_id: string | null;
          owner_guest_session_id: string | null;
          owner_key: string;
          customer_display_name: string | null;
          intake_data: unknown;
          starts_at: Date;
          ends_at: Date;
          status: AppointmentStatus;
          ticket_id: string | null;
          notes: string | null;
          version: number;
        }>
      >`
        SELECT id, organization_id, branch_id, service_id, staff_id,
               owner_user_id, owner_guest_session_id, owner_key,
               customer_display_name, intake_data, starts_at, ends_at,
               status, ticket_id, notes, version
        FROM appointments
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      return rows[0] ?? null;
    },

    listByOwnerKey(db: DbClient, ownerKey: string) {
      return db.appointment.findMany({
        where: { ownerKey },
        include: APPOINTMENT_INCLUDE,
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
        take: 50,
      });
    },

    listByBranch(
      db: DbClient,
      organizationId: string,
      branchId: string,
      dateRange?: { start: Date; end: Date },
    ) {
      return db.appointment.findMany({
        where: {
          organizationId,
          branchId,
          ...(dateRange ? { startsAt: { gte: dateRange.start, lt: dateRange.end } } : {}),
        },
        include: APPOINTMENT_INCLUDE,
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
        take: 100,
      });
    },

    findOpenQueueForService(
      db: DbClient,
      organizationId: string,
      branchId: string,
      serviceId: string,
    ) {
      return db.queue.findFirst({
        where: { organizationId, branchId, serviceId, status: 'OPEN' },
        orderBy: { createdAt: 'desc' },
      });
    },
  };
}
