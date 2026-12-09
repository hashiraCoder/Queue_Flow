import { describe, expect, it } from 'vitest';
import { getAllowedOrigins, isAllowedOrigin, parseEnv, resolveCookieOptions } from './env.js';

describe('parseEnv', () => {
  const validEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    PORT: '4000',
    APP_ORIGIN: 'http://localhost:5173',
    API_PUBLIC_URL: 'http://localhost:4000',
    DATABASE_URL: 'postgresql://queueflow:queueflow_dev@localhost:5433/queueflow_dev',
    COOKIE_SECRET: 'a-very-secure-test-cookie-secret-32chars',
    CSRF_SECRET: 'a-very-secure-test-csrf-secret-32chars',
  };

  it('parses valid environment configuration with defaults', () => {
    const parsed = parseEnv(validEnv);
    expect(parsed.PORT).toBe(4000);
    expect(parsed.EMAIL_PROVIDER).toBe('disabled');
    expect(parsed.WORKER_MODE).toBe('embedded');
    expect(parsed.GOOGLE_CLIENT_ID).toBe('');
  });

  it('throws when DATABASE_URL is missing', () => {
    const invalid = { ...validEnv };
    delete invalid.DATABASE_URL;
    expect(() => parseEnv(invalid)).toThrow(/DATABASE_URL/);
  });

  it('throws when COOKIE_SECRET is shorter than 32 characters', () => {
    expect(() => parseEnv({ ...validEnv, COOKIE_SECRET: 'too-short' })).toThrow(/COOKIE_SECRET/);
  });

  it('rejects dev-only placeholder secrets when NODE_ENV=production', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
        COOKIE_SECRET: 'dev-only-change-me-queueflow-cookie-secret-32chars',
      }),
    ).toThrow(/production requires non-placeholder/i);
  });

  it('normalizes APP_ORIGIN and parses extra CORS_ORIGINS cleanly', () => {
    const parsed = parseEnv({
      ...validEnv,
      APP_ORIGIN: 'https://queueflow.vercel.app/',
      CORS_ORIGINS: 'https://preview.queueflow.vercel.app/, https://app.queueflow.example',
    });
    expect(getAllowedOrigins(parsed)).toEqual([
      'https://queueflow.vercel.app',
      'https://preview.queueflow.vercel.app',
      'https://app.queueflow.example',
    ]);
    expect(isAllowedOrigin('https://queueflow.vercel.app', parsed)).toBe(true);
    expect(isAllowedOrigin('https://evil.example', parsed)).toBe(false);
  });

  it('resolves cross-site SameSite=None cookies automatically in production when domains differ', () => {
    const splitProd = parseEnv({
      ...validEnv,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://queueflow.vercel.app',
      API_PUBLIC_URL: 'https://queueflow-api.onrender.com',
    });
    expect(resolveCookieOptions(splitProd)).toEqual({
      sameSite: 'none',
      secure: true,
    });

    const customSubdomain = parseEnv({
      ...validEnv,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://app.queueflow.example',
      API_PUBLIC_URL: 'https://api.queueflow.example',
      COOKIE_DOMAIN: '.queueflow.example',
    });
    expect(resolveCookieOptions(customSubdomain)).toEqual({
      sameSite: 'lax',
      secure: true,
      domain: '.queueflow.example',
    });
  });
});
