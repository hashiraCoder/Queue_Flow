import type { AppointmentSlotDto } from '@queueflow/shared-types';

export interface SlotHoursRule {
  dayOfWeek: number;
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
}

export interface SlotHolidayRule {
  holidayDate: string; // YYYY-MM-DD
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface SlotStaffRule {
  staffId: string;
  schedules: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isWorking: boolean;
  }>;
}

export interface ExistingBookedWindow {
  staffId: string | null;
  startsAt: Date;
  endsAt: Date;
}

function parseMinutes(hhmm: string): number {
  const parts = hhmm.split(':').map((n) => Number.parseInt(n, 10));
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function formatClockLabel(minutesFromMidnight: number): string {
  const h24 = Math.floor(minutesFromMidnight / 60) % 24;
  const m = minutesFromMidnight % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Converts YYYY-MM-DD + HH:mm in a target IANA timezone into an exact UTC Date
 * using standard Intl.DateTimeFormat (DST-safe via two-pass offset refinement).
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  minutesFromMidnight: number,
  timeZone: string,
): Date {
  const [year, month, day] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const hour = Math.floor(minutesFromMidnight / 60);
  const minute = minutesFromMidnight % 60;
  const targetAsUtc = Date.UTC(year!, month! - 1, day!, hour, minute, 0, 0);

  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const getLocalAsUtcMs = (instantMs: number) => {
    const parts = Object.fromEntries(
      fmt.formatToParts(new Date(instantMs)).map((p) => [p.type, p.value]),
    );
    return Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour === '24' ? '0' : parts.hour),
      Number(parts.minute),
      0,
      0,
    );
  };

  let candidate = targetAsUtc;
  for (let i = 0; i < 2; i++) {
    const represented = getLocalAsUtcMs(candidate);
    candidate += targetAsUtc - represented;
  }
  return new Date(candidate);
}

export function getDayOfWeekForDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

export function computeAvailableSlots(params: {
  dateStr: string;
  timeZone: string;
  durationSeconds: number;
  branchHours: SlotHoursRule[];
  holiday: SlotHolidayRule | null;
  eligibleStaff: SlotStaffRule[];
  requestedStaffId?: string;
  existingBookings: ExistingBookedWindow[];
  now?: Date;
  maxCapacityWithoutStaff?: number;
}): AppointmentSlotDto[] {
  const now = params.now ?? new Date();
  const durationMinutes = Math.max(10, Math.min(240, Math.ceil(params.durationSeconds / 60)));
  const stepMinutes = durationMinutes <= 20 ? 15 : 30;
  const dayOfWeek = getDayOfWeekForDateStr(params.dateStr);

  // Determine branch open window
  let branchOpenMin = 9 * 60;
  let branchCloseMin = 18 * 60;
  let branchClosed = false;

  if (params.holiday) {
    if (params.holiday.isClosed) {
      return [];
    }
    if (params.holiday.openTime && params.holiday.closeTime) {
      branchOpenMin = parseMinutes(params.holiday.openTime);
      branchCloseMin = parseMinutes(params.holiday.closeTime);
    }
  } else if (params.branchHours.length > 0) {
    const dayRule = params.branchHours.find((h) => h.dayOfWeek === dayOfWeek);
    if (dayRule) {
      if (dayRule.isClosed || !dayRule.openTime || !dayRule.closeTime) {
        return [];
      }
      branchOpenMin = parseMinutes(dayRule.openTime);
      branchCloseMin = parseMinutes(dayRule.closeTime);
    } else {
      branchClosed = dayOfWeek === 0;
    }
  }

  if (branchClosed || branchCloseMin <= branchOpenMin) {
    return [];
  }

  const candidateStaff = params.requestedStaffId
    ? params.eligibleStaff.filter((s) => s.staffId === params.requestedStaffId)
    : params.eligibleStaff;

  if (params.requestedStaffId && candidateStaff.length === 0) {
    return [];
  }

  const slots: AppointmentSlotDto[] = [];

  for (
    let startMin = branchOpenMin;
    startMin + durationMinutes <= branchCloseMin;
    startMin += stepMinutes
  ) {
    const endMin = startMin + durationMinutes;
    const startsAt = zonedDateTimeToUtc(params.dateStr, startMin, params.timeZone);
    const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);

    if (startsAt.getTime() <= now.getTime() + 60_000) {
      continue;
    }

    const overlappingBookings = params.existingBookings.filter(
      (b) => b.startsAt.getTime() < endsAt.getTime() && b.endsAt.getTime() > startsAt.getTime(),
    );

    if (candidateStaff.length === 0) {
      // Branch has no dedicated staff assigned yet: enforce single-branch slot capacity limit
      const cap = params.maxCapacityWithoutStaff ?? 1;
      if (overlappingBookings.length >= cap) {
        continue;
      }
      slots.push({
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        label: formatClockLabel(startMin),
        availableStaffIds: [],
      });
      continue;
    }

    const freeStaffIds: string[] = [];
    for (const st of candidateStaff) {
      // Check staff weekly shift schedule if defined
      if (st.schedules.length > 0) {
        const shift = st.schedules.find((s) => s.dayOfWeek === dayOfWeek);
        if (!shift || !shift.isWorking) continue;
        const shiftStart = parseMinutes(shift.startTime);
        const shiftEnd = parseMinutes(shift.endTime);
        if (startMin < shiftStart || endMin > shiftEnd) continue;
      }

      const staffBusy = overlappingBookings.some((b) => b.staffId === st.staffId);
      if (!staffBusy) {
        freeStaffIds.push(st.staffId);
      }
    }

    if (freeStaffIds.length > 0) {
      slots.push({
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        label: formatClockLabel(startMin),
        availableStaffIds: freeStaffIds,
      });
    }
  }

  return slots;
}
