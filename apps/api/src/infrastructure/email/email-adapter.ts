import { logger } from '../../shared/logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailAdapter {
  readonly enabled: boolean;
  send(message: EmailMessage): Promise<{ delivered: boolean }>;
}

/**
 * Disabled-by-default email adapter. Core authentication, registration, and queue joins
 * must never depend on email delivery.
 */
export function createEmailAdapter(provider: 'disabled' | 'smtp'): EmailAdapter {
  if (provider === 'disabled') {
    return {
      enabled: false,
      async send(message: EmailMessage) {
        logger.debug({ subject: message.subject }, 'Email adapter disabled; skipping delivery');
        return { delivered: false };
      },
    };
  }

  return {
    enabled: false,
    async send(message: EmailMessage) {
      logger.warn(
        { subject: message.subject },
        'SMTP adapter is not configured for MVP; skipping delivery',
      );
      return { delivered: false };
    },
  };
}
