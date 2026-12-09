import { ERROR_CODES, ROLES } from '@queueflow/shared-types';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { resetEnvCacheForTesting } from '../../config/env.js';
import type { AuthContextResolver } from '../../middleware/auth.js';
import type { RateLimitStore } from '../../middleware/rate-limit.js';
import { sha256Hex } from '../../shared/crypto.js';

function createInMemoryRateLimitStore(): RateLimitStore {
  const counts = new Map<string, number>();
  return {
    async consume(key, windowMs) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return { count: next, resetAt: new Date(Date.now() + windowMs) };
    },
  };
}

describe('Phase 2 Auth Middleware, CSRF, RBAC, Rate Limiting & Optional OIDC', () => {
  const validUserToken = 'valid-user-session-token';
  const revokedUserToken = 'revoked-user-session-token';
  const expiredUserToken = 'expired-user-session-token';
  const guestToken = 'valid-guest-session-token';
  const csrfToken = 'valid-csrf-token-value';
  const orgId = '11111111-1111-4111-8111-111111111111';

  const mockResolver: AuthContextResolver = {
    async resolveUserSession(tokenHash) {
      if (tokenHash === sha256Hex(revokedUserToken)) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_REVOKED };
      }
      if (tokenHash === sha256Hex(expiredUserToken)) {
        return { auth: null, failureCode: ERROR_CODES.SESSION_EXPIRED };
      }
      if (tokenHash === sha256Hex(validUserToken)) {
        return {
          auth: {
            actorType: 'user',
            sessionId: '22222222-2222-4222-8222-222222222222',
            csrfTokenHash: sha256Hex(csrfToken),
            user: {
              id: '33333333-3333-4333-8333-333333333333',
              username: 'operator1',
              email: null,
              displayName: 'Operator One',
              platformRole: ROLES.CUSTOMER,
              isActive: true,
              memberships: [
                {
                  id: '44444444-4444-4444-8444-444444444444',
                  organizationId: orgId,
                  organizationSlug: 'demo-org',
                  organizationName: 'Demo Org',
                  branchId: null,
                  role: ROLES.COUNTER_OPERATOR,
                },
              ],
            },
          },
        };
      }
      return { auth: null };
    },
    async resolveGuestSession(tokenHash) {
      if (tokenHash === sha256Hex(guestToken)) {
        return {
          auth: {
            actorType: 'guest',
            sessionId: '55555555-5555-4555-8555-555555555555',
            csrfTokenHash: sha256Hex(csrfToken),
            guest: {
              id: '55555555-5555-4555-8555-555555555555',
              displayLabel: 'Guest Visitor',
              expiresAt: new Date(Date.now() + 3600_000),
            },
          },
        };
      }
      return { auth: null };
    },
  };

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    process.env.APP_ORIGIN = 'http://localhost:5173';
    process.env.DATABASE_URL = 'postgresql://queueflow:queueflow_dev@localhost:5433/queueflow_test';
    process.env.COOKIE_SECRET = 'test-cookie-secret-minimum-32-characters';
    process.env.CSRF_SECRET = 'test-csrf-secret-minimum-32-characters!!';
    process.env.GOOGLE_CLIENT_ID = '';
    resetEnvCacheForTesting();
  });

  it('reports googleOidcEnabled=false cleanly when GOOGLE_CLIENT_ID is unset', async () => {
    const app = createApp({
      authResolver: mockResolver,
      authOptions: { rateLimitStore: createInMemoryRateLimitStore() },
      invitationsOptions: { rateLimitStore: createInMemoryRateLimitStore() },
    });

    const meRes = await request(app).get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.authenticated).toBe(false);
    expect(meRes.body.googleOidcEnabled).toBe(false);

    const googleRes = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'fake-google-token-value-123456' });
    expect(googleRes.status).toBe(503);
    expect(googleRes.body.error.code).toBe(ERROR_CODES.GOOGLE_OIDC_DISABLED);
  });

  it('rejects revoked and expired sessions with 401 and specific error codes', async () => {
    const app = createApp({
      authResolver: mockResolver,
      authOptions: { rateLimitStore: createInMemoryRateLimitStore() },
      invitationsOptions: { rateLimitStore: createInMemoryRateLimitStore() },
    });

    const revokedRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', `qf_session=${revokedUserToken}`)
      .set('X-CSRF-Token', csrfToken);
    expect(revokedRes.status).toBe(401);
    expect(revokedRes.body.error.code).toBe(ERROR_CODES.SESSION_REVOKED);

    const expiredRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', `qf_session=${expiredUserToken}`)
      .set('X-CSRF-Token', csrfToken);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe(ERROR_CODES.SESSION_EXPIRED);
  });

  it('enforces CSRF token and Origin checks on unsafe cookie-authenticated requests', async () => {
    const app = createApp({
      authResolver: mockResolver,
      authOptions: { rateLimitStore: createInMemoryRateLimitStore() },
      invitationsOptions: { rateLimitStore: createInMemoryRateLimitStore() },
    });

    const missingCsrf = await request(app)
      .post('/api/v1/organizations')
      .set('Cookie', `qf_session=${validUserToken}`)
      .send({ name: 'Test Org', slug: 'test-org' });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe(ERROR_CODES.CSRF_INVALID);

    const crossOrigin = await request(app)
      .post('/api/v1/organizations')
      .set('Cookie', `qf_session=${validUserToken}`)
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Test Org', slug: 'test-org' });
    expect(crossOrigin.status).toBe(403);
    expect(crossOrigin.body.error.code).toBe(ERROR_CODES.CSRF_INVALID);
  });

  it('blocks guest sessions and non-owner operators from privileged endpoints (RBAC)', async () => {
    const app = createApp({
      authResolver: mockResolver,
      authOptions: { rateLimitStore: createInMemoryRateLimitStore() },
      invitationsOptions: { rateLimitStore: createInMemoryRateLimitStore() },
    });

    const guestAttempt = await request(app)
      .post('/api/v1/organizations')
      .set('Cookie', `qf_guest=${guestToken}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Blocked', slug: 'blocked' });
    expect(guestAttempt.status).toBe(403);
    expect(guestAttempt.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    const operatorInviteAttempt = await request(app)
      .post(`/api/v1/organizations/${orgId}/invitations`)
      .set('Cookie', `qf_session=${validUserToken}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ role: ROLES.COUNTER_OPERATOR });
    expect(operatorInviteAttempt.status).toBe(403);
    expect(operatorInviteAttempt.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
  });

  it('enforces rate limits with 429 and Retry-After', async () => {
    const rateLimitStore = createInMemoryRateLimitStore();
    const app = createApp({
      authResolver: mockResolver,
      authOptions: { rateLimitStore },
      invitationsOptions: { rateLimitStore },
    });

    for (let i = 0; i < 20; i += 1) {
      const res = await request(app).post('/api/v1/auth/login').send({});
      expect(res.status).toBe(400);
    }

    const limited = await request(app).post('/api/v1/auth/login').send({});
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(limited.body.error.code).toBe(ERROR_CODES.RATE_LIMITED);
  });
});
