import { z } from 'zod';
import { apiErrorSchema, openApiRegistry } from '../../shared/openapi.js';

export const healthLiveSchema = openApiRegistry.register(
  'HealthLiveResponse',
  z.object({
    status: z.literal('ok'),
    service: z.string(),
    uptimeSeconds: z.number(),
    timestamp: z.string(),
  }),
);

export const healthReadySchema = openApiRegistry.register(
  'HealthReadyResponse',
  z.object({
    status: z.enum(['ready', 'degraded']),
    database: z.enum(['up', 'down']),
    timestamp: z.string(),
  }),
);

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/health/live',
  tags: ['Health'],
  summary: 'Liveness probe',
  responses: {
    200: {
      description: 'API server is running',
      content: {
        'application/json': {
          schema: healthLiveSchema,
        },
      },
    },
  },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/health/ready',
  tags: ['Health'],
  summary: 'Readiness probe verifying PostgreSQL connectivity',
  responses: {
    200: {
      description: 'PostgreSQL is reachable',
      content: {
        'application/json': {
          schema: healthReadySchema,
        },
      },
    },
    503: {
      description: 'PostgreSQL is unavailable',
      content: {
        'application/json': {
          schema: apiErrorSchema,
        },
      },
    },
  },
});
