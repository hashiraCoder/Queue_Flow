import { ERROR_CODES } from '@queueflow/shared-types';
import express from 'express';
import { Writable } from 'node:stream';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler, isDatabaseUnavailableError } from '../middleware/error-handler.js';
import { requestIdMiddleware } from '../middleware/request-id.js';
import { createLogger } from './logger.js';

describe('Phase 9 Failure-Mode Resilience & Log Redaction', () => {
  it('classifies Prisma and PostgreSQL connection failures as database-unavailable', () => {
    const prismaInit = new Error('Can not initialize');
    prismaInit.name = 'PrismaClientInitializationError';
    expect(isDatabaseUnavailableError(prismaInit)).toBe(true);

    const p1001 = Object.assign(new Error('DB unreachable'), { code: 'P1001' });
    expect(isDatabaseUnavailableError(p1001)).toBe(true);

    const wrapped = new Error('Query failed', {
      cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
    });
    expect(isDatabaseUnavailableError(wrapped)).toBe(true);

    const aggregate = new AggregateError(
      [Object.assign(new Error('connect ECONNREFUSED ::1:5433'), { code: 'ECONNREFUSED' })],
      '',
    );
    expect(isDatabaseUnavailableError(aggregate)).toBe(true);

    expect(isDatabaseUnavailableError(new Error('Business logic error'))).toBe(false);
  });

  it('returns HTTP 503 with structured error envelope when PostgreSQL becomes unavailable mid-request', async () => {
    const app = express();
    app.use(requestIdMiddleware);
    app.get('/test-db-failure', () => {
      throw Object.assign(new Error('admin shutdown'), { code: '57P01' });
    });
    app.use(errorHandler);

    const res = await request(app).get('/test-db-failure');
    expect(res.status).toBe(503);
    expect(res.headers['x-request-id']).toMatch(/^req_/);
    expect(res.body.error.code).toBe(ERROR_CODES.DATABASE_UNAVAILABLE);
    expect(res.body.error.message).toBe('Authoritative database is currently unavailable');
  });

  it('redacts credentials, session cookies, tokens, and recovery codes in production logger config', () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString('utf8'));
        callback();
      },
    });

    const redactedLogger = createLogger('info', sink);

    redactedLogger.info(
      {
        req: {
          headers: {
            cookie: 'qf_session=secret-session-cookie-xyz',
            authorization: 'Bearer super-secret-jwt',
            'x-csrf-token': 'csrf-secret-value',
          },
        },
        payload: {
          password: 'PlaintextPassword!123',
          temporaryPassword: 'TempPassword!456',
          recoveryCode: 'RC-9999-AAAA',
          recoveryCodes: ['RC-1', 'RC-2'],
          inviteToken: 'inv-secret-token',
          sessionToken: 'sess-secret-token',
          guestToken: 'guest-secret-token',
          idToken: 'oidc-id-token',
        },
      },
      'Audit auth debug test',
    );

    const serialized = lines.join('');
    expect(serialized).not.toContain('secret-session-cookie-xyz');
    expect(serialized).not.toContain('super-secret-jwt');
    expect(serialized).not.toContain('csrf-secret-value');
    expect(serialized).not.toContain('PlaintextPassword!123');
    expect(serialized).not.toContain('TempPassword!456');
    expect(serialized).not.toContain('RC-9999-AAAA');
    expect(serialized).not.toContain('inv-secret-token');
    expect(serialized).not.toContain('sess-secret-token');
    expect(serialized).not.toContain('guest-secret-token');
    expect(serialized).not.toContain('oidc-id-token');
    expect(serialized).toContain('[REDACTED]');
  });
});
