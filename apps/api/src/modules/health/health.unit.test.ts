import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

describe('Health & OpenAPI endpoints', () => {
  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://queueflow:queueflow_dev@localhost:5433/queueflow_test';
    process.env.COOKIE_SECRET = 'test-cookie-secret-minimum-32-characters';
    process.env.CSRF_SECRET = 'test-csrf-secret-minimum-32-characters!!';
  });

  it('GET /api/v1/health/live returns 200 and X-Request-Id', async () => {
    const app = createApp({
      healthDeps: { checkDbReady: async () => true },
    });

    const res = await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toMatch(/^req_/);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('queueflow-api');
  });

  it('GET /api/v1/health/ready returns 200 when PostgreSQL is up', async () => {
    const app = createApp({
      healthDeps: { checkDbReady: async () => true },
    });

    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.database).toBe('up');
  });

  it('GET /api/v1/health/ready returns 503 when PostgreSQL is unavailable', async () => {
    const app = createApp({
      healthDeps: { checkDbReady: async () => false },
    });

    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
    expect(res.body.database).toBe('down');
  });

  it('GET /api/v1/openapi.json returns OpenAPI 3.1 document', async () => {
    const app = createApp({
      healthDeps: { checkDbReady: async () => true },
    });

    const res = await request(app).get('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/api/v1/health/live']).toBeDefined();
  });

  it('returns structured 404 envelope with requestId for unknown routes', async () => {
    const app = createApp({
      healthDeps: { checkDbReady: async () => true },
    });

    const res = await request(app)
      .get('/api/v1/nonexistent')
      .set('X-Request-Id', 'req_custom_12345');
    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toBe('req_custom_12345');
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBe('req_custom_12345');
  });
});
