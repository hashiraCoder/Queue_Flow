import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

extendZodWithOpenApi(z);

export const openApiRegistry = new OpenAPIRegistry();

export const apiErrorSchema = openApiRegistry.register(
  'ApiErrorResponse',
  z.object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      requestId: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  }),
);

export function buildOpenApiDocument(serverUrl: string): Record<string, unknown> {
  const generator = new OpenApiGeneratorV31(openApiRegistry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'QueueFlow API',
      version: '1.0.0',
      description: 'Multi-tenant virtual queue and service orchestration REST API.',
    },
    servers: [{ url: serverUrl }],
  }) as unknown as Record<string, unknown>;
}
