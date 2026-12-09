import { ERROR_CODES, TICKET_STATUS, type TicketStatus } from '@queueflow/shared-types';
import { AppError } from '../../shared/errors.js';

const ALLOWED_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  [TICKET_STATUS.WAITING]: [TICKET_STATUS.CALLED, TICKET_STATUS.CANCELLED],
  [TICKET_STATUS.CALLED]: [TICKET_STATUS.SERVING, TICKET_STATUS.NO_SHOW, TICKET_STATUS.CANCELLED],
  [TICKET_STATUS.SERVING]: [TICKET_STATUS.COMPLETED, TICKET_STATUS.ABORTED],
  [TICKET_STATUS.NO_SHOW]: [TICKET_STATUS.WAITING],
  [TICKET_STATUS.COMPLETED]: [],
  [TICKET_STATUS.CANCELLED]: [],
  [TICKET_STATUS.ABORTED]: [],
};

const TERMINAL_STATUSES = new Set<TicketStatus>([
  TICKET_STATUS.COMPLETED,
  TICKET_STATUS.CANCELLED,
  TICKET_STATUS.ABORTED,
]);

const ACTIVE_STATUSES = new Set<TicketStatus>([
  TICKET_STATUS.WAITING,
  TICKET_STATUS.CALLED,
  TICKET_STATUS.SERVING,
]);

export function isTerminalStatus(status: TicketStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function isActiveTicketStatus(status: TicketStatus): boolean {
  return ACTIVE_STATUSES.has(status);
}

export function assertValidTicketTransition(
  from: TicketStatus,
  to: TicketStatus,
  options: { allowRejoinOnNoShow?: boolean } = {},
): void {
  if (isTerminalStatus(from)) {
    throw AppError.conflict(
      ERROR_CODES.CONFLICT_STATE_TRANSITION,
      `Ticket is in terminal state ${from} and cannot transition to ${to}`,
    );
  }

  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw AppError.conflict(
      ERROR_CODES.CONFLICT_STATE_TRANSITION,
      `Invalid ticket transition from ${from} to ${to}`,
    );
  }

  if (
    from === TICKET_STATUS.NO_SHOW &&
    to === TICKET_STATUS.WAITING &&
    !options.allowRejoinOnNoShow
  ) {
    throw AppError.conflict(
      ERROR_CODES.CONFLICT_STATE_TRANSITION,
      'This service does not allow rejoining after NO_SHOW',
    );
  }
}
