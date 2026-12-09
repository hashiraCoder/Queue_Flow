import { ERROR_CODES, TICKET_STATUS } from '@queueflow/shared-types';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../shared/errors.js';
import {
  assertValidTicketTransition,
  isActiveTicketStatus,
  isTerminalStatus,
} from './ticket-state-machine.js';

describe('ticket-state-machine', () => {
  it('allows valid lifecycle transitions', () => {
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.WAITING, TICKET_STATUS.CALLED),
    ).not.toThrow();
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.WAITING, TICKET_STATUS.CANCELLED),
    ).not.toThrow();
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.CALLED, TICKET_STATUS.SERVING),
    ).not.toThrow();
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.CALLED, TICKET_STATUS.NO_SHOW),
    ).not.toThrow();
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.CALLED, TICKET_STATUS.CANCELLED),
    ).not.toThrow();
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.SERVING, TICKET_STATUS.COMPLETED),
    ).not.toThrow();
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.SERVING, TICKET_STATUS.ABORTED),
    ).not.toThrow();
  });

  it('enforces rejoin policy on NO_SHOW -> WAITING', () => {
    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.NO_SHOW, TICKET_STATUS.WAITING, {
        allowRejoinOnNoShow: false,
      }),
    ).toThrow(/does not allow rejoining/);

    expect(() =>
      assertValidTicketTransition(TICKET_STATUS.NO_SHOW, TICKET_STATUS.WAITING, {
        allowRejoinOnNoShow: true,
      }),
    ).not.toThrow();
  });

  it('rejects transitions out of terminal states and invalid jumps with 409 CONFLICT_STATE_TRANSITION', () => {
    const invalidPairs = [
      [TICKET_STATUS.WAITING, TICKET_STATUS.COMPLETED],
      [TICKET_STATUS.WAITING, TICKET_STATUS.SERVING],
      [TICKET_STATUS.CALLED, TICKET_STATUS.COMPLETED],
      [TICKET_STATUS.SERVING, TICKET_STATUS.CANCELLED],
      [TICKET_STATUS.COMPLETED, TICKET_STATUS.WAITING],
      [TICKET_STATUS.CANCELLED, TICKET_STATUS.WAITING],
      [TICKET_STATUS.ABORTED, TICKET_STATUS.SERVING],
    ] as const;

    for (const [from, to] of invalidPairs) {
      try {
        assertValidTicketTransition(from, to, { allowRejoinOnNoShow: true });
        expect.unreachable(`Expected ${from} -> ${to} to throw`);
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(409);
        expect((err as AppError).code).toBe(ERROR_CODES.CONFLICT_STATE_TRANSITION);
      }
    }
  });

  it('classifies terminal and active ticket statuses accurately', () => {
    expect(isTerminalStatus(TICKET_STATUS.COMPLETED)).toBe(true);
    expect(isTerminalStatus(TICKET_STATUS.CANCELLED)).toBe(true);
    expect(isTerminalStatus(TICKET_STATUS.ABORTED)).toBe(true);
    expect(isTerminalStatus(TICKET_STATUS.NO_SHOW)).toBe(false);

    expect(isActiveTicketStatus(TICKET_STATUS.WAITING)).toBe(true);
    expect(isActiveTicketStatus(TICKET_STATUS.CALLED)).toBe(true);
    expect(isActiveTicketStatus(TICKET_STATUS.SERVING)).toBe(true);
    expect(isActiveTicketStatus(TICKET_STATUS.COMPLETED)).toBe(false);
  });
});
