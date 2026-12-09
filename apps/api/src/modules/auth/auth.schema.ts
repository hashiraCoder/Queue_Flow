import { z } from 'zod';
import { apiErrorSchema, openApiRegistry } from '../../shared/openapi.js';

export const registerSchema = openApiRegistry.register(
  'RegisterRequest',
  z.object({
    username: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, ., _, -'),
    password: z.string().min(8).max(128),
    displayName: z.string().trim().min(1).max(120),
    email: z.string().trim().email().max(320).optional(),
  }),
);

export const loginSchema = openApiRegistry.register(
  'LoginRequest',
  z.object({
    identifier: z.string().trim().min(1).max(320),
    password: z.string().min(1).max(128),
  }),
);

export const googleAuthSchema = openApiRegistry.register(
  'GoogleAuthRequest',
  z.object({
    idToken: z.string().min(10).max(4096),
  }),
);

export const guestSessionSchema = openApiRegistry.register(
  'GuestSessionRequest',
  z.object({
    displayLabel: z.string().trim().min(1).max(64).optional(),
  }),
);

export const recoverySchema = openApiRegistry.register(
  'RecoveryRequest',
  z.object({
    identifier: z.string().trim().min(1).max(320),
    recoveryCode: z.string().trim().min(8).max(64),
    newPassword: z.string().min(8).max(128),
  }),
);

export const adminRecoverySchema = openApiRegistry.register(
  'AdminRecoveryRequest',
  z.object({
    organizationId: z.string().uuid(),
    targetUserId: z.string().uuid(),
    temporaryPassword: z.string().min(8).max(128),
  }),
);

export const authSuccessSchema = openApiRegistry.register(
  'AuthSuccessResponse',
  z.object({
    actorType: z.enum(['user', 'guest']),
    csrfToken: z.string(),
    user: z.record(z.string(), z.unknown()).optional(),
    guest: z.record(z.string(), z.unknown()).optional(),
    recoveryCodes: z.array(z.string()).optional(),
  }),
);

for (const [path, summary, schema] of [
  ['/api/v1/auth/register', 'Register local staff/customer account', registerSchema],
  ['/api/v1/auth/login', 'Authenticate with username/email and password', loginSchema],
  ['/api/v1/auth/google', 'Authenticate with Google OIDC ID token', googleAuthSchema],
  ['/api/v1/auth/guest', 'Create passwordless guest session', guestSessionSchema],
  ['/api/v1/auth/recovery', 'Recover account using single-use recovery code', recoverySchema],
] as const) {
  openApiRegistry.registerPath({
    method: 'post',
    path,
    tags: ['Auth'],
    summary,
    request: {
      body: {
        content: {
          'application/json': {
            schema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Authenticated',
        content: { 'application/json': { schema: authSuccessSchema } },
      },
      400: {
        description: 'Validation error',
        content: { 'application/json': { schema: apiErrorSchema } },
      },
      401: {
        description: 'Invalid credentials',
        content: { 'application/json': { schema: apiErrorSchema } },
      },
      429: {
        description: 'Rate limit exceeded',
        content: { 'application/json': { schema: apiErrorSchema } },
      },
    },
  });
}

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/auth/me',
  tags: ['Auth'],
  summary: 'Inspect current user or guest session',
  responses: {
    200: {
      description: 'Session state',
    },
  },
});
