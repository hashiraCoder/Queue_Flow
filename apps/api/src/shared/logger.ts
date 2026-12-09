import pino, { type DestinationStream, type Logger } from 'pino';

export function createLogger(level = 'info', destination?: DestinationStream): Logger {
  const options = {
    level,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.passwordHash',
        '*.temporaryPassword',
        '*.newPassword',
        '*.confirmPassword',
        '*.token',
        '*.tokenHash',
        '*.sessionToken',
        '*.guestToken',
        '*.recoveryCode',
        '*.recoveryCodes',
        '*.invitationToken',
        '*.inviteToken',
        '*.idToken',
        '*.secret',
        'password',
        'temporaryPassword',
        'recoveryCode',
        'recoveryCodes',
        'inviteToken',
        'sessionToken',
        'guestToken',
        'idToken',
      ],
      censor: '[REDACTED]',
    },
    base: {
      service: 'queueflow-api',
    },
  };

  return destination ? pino(options, destination) : pino(options);
}

export const logger = createLogger(
  process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
);
