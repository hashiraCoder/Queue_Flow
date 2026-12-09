import { describe, expect, it } from 'vitest';
import { computeAvailableSlots } from './slots.js';

describe('Appointment Slot Computation (Pure)', () => {
  it('generates slots inside branch hours, excludes closed holidays & past slots, and removes staff overlaps', () => {
    const now = new Date('2026-12-20T04:00:00.000Z'); // 09:30 AM IST on Dec 20
    const branchHours = [
      { dayOfWeek: 1, openTime: '09:00', closeTime: '11:00', isClosed: false }, // Monday Dec 21, 2026
    ];

    const slots = computeAvailableSlots({
      dateStr: '2026-12-21',
      timeZone: 'Asia/Kolkata',
      durationSeconds: 1800, // 30m
      branchHours,
      holiday: null,
      eligibleStaff: [
        {
          staffId: 'staff-1',
          schedules: [{ dayOfWeek: 1, startTime: '09:00', endTime: '11:00', isWorking: true }],
        },
        {
          staffId: 'staff-2',
          schedules: [{ dayOfWeek: 1, startTime: '10:00', endTime: '11:00', isWorking: true }],
        },
      ],
      existingBookings: [
        {
          staffId: 'staff-1',
          startsAt: new Date('2026-12-21T03:30:00.000Z'), // 09:00 AM IST
          endsAt: new Date('2026-12-21T04:00:00.000Z'), // 09:30 AM IST
        },
      ],
      now,
    });

    // At 09:00 AM IST, staff-1 is booked and staff-2 hasn't started shift (starts 10:00 AM IST) -> omitted!
    expect(slots.map((s) => s.label)).toEqual(['9:30 AM', '10:00 AM', '10:30 AM']);
    expect(slots[0]?.availableStaffIds).toEqual(['staff-1']);
    expect(slots[1]?.availableStaffIds).toEqual(['staff-1', 'staff-2']);
  });

  it('returns empty slots on closed holiday exceptions', () => {
    const slots = computeAvailableSlots({
      dateStr: '2026-12-25',
      timeZone: 'Asia/Kolkata',
      durationSeconds: 1800,
      branchHours: [{ dayOfWeek: 5, openTime: '09:00', closeTime: '18:00', isClosed: false }],
      holiday: { holidayDate: '2026-12-25', isClosed: true, openTime: null, closeTime: null },
      eligibleStaff: [{ staffId: 'staff-1', schedules: [] }],
      existingBookings: [],
      now: new Date('2026-12-20T04:00:00.000Z'),
    });

    expect(slots).toEqual([]);
  });
});
