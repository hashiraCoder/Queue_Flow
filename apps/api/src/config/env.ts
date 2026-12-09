import { config as loadDotenv } from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

loadDotenv({ path: path.resolve(process.cwd(), '../../.env') });
loadDotenv();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().optional().default(''),
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  TEST_DATABASE_URL: z.string().optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(200).default(20),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET must be at least 32 characters'),
  CSRF_SECRET: z.string().min(32, 'CSRF_SECRET must be at least 32 characters'),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).optional(),
  COOKIE_DOMAIN: z.string().optional().default(''),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  GUEST_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  EMAIL_PROVIDER: z.enum(['disabled', 'smtp']).default('disabled'),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().optional().default('mailto:ops@queueflow.local'),
  WORKER_MODE: z.enum(['embedded', 'standalone', 'disabled']).default('embedded'),
  LRU_CACHE_MAX_ITEMS: z.coerce.number().int().min(10).max(50000).default(500),
  LRU_CACHE_TTL_MS: z.coerce.number().int().min(1000).max(3600000).default(300000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    (parsed.data.COOKIE_SECRET.startsWith('dev-only-') ||
      parsed.data.CSRF_SECRET.startsWith('dev-only-'))
  ) {
    throw new Error(
      'Invalid environment configuration: production requires non-placeholder COOKIE_SECRET and CSRF_SECRET',
    );
  }
  return parsed.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTesting(): void {
  cachedEnv = null;
}

function normalizeOrigin(rawUrl: string): string {
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return rawUrl.trim().replace(/\/+$/, '');
  }
}

export function getAllowedOrigins(env: AppEnv): string[] {
  const origins = new Set<string>([normalizeOrigin(env.APP_ORIGIN)]);
  for (const extra of env.CORS_ORIGINS.split(',')) {
    const trimmed = extra.trim();
    if (trimmed.length > 0) {
      origins.add(normalizeOrigin(trimmed));
    }
  }
  return Array.from(origins);
}

export function isAllowedOrigin(origin: string, env: AppEnv): boolean {
  return getAllowedOrigins(env).includes(normalizeOrigin(origin));
}

function isCrossSiteHttps(env: AppEnv): boolean {
  try {
    const appUrl = new URL(env.APP_ORIGIN);
    const apiUrl = new URL(env.API_PUBLIC_URL);
    return (
      env.NODE_ENV === 'production' &&
      appUrl.protocol === 'https:' &&
      appUrl.hostname !== apiUrl.hostname &&
      !env.COOKIE_DOMAIN.trim()
    );
  } catch {
    return false;
  }
}

export function resolveCookieOptions(env: AppEnv): {
  sameSite: 'lax' | 'strict' | 'none';
  secure: boolean;
  domain?: string;
} {
  const sameSite = env.COOKIE_SAME_SITE ?? (isCrossSiteHttps(env) ? 'none' : 'lax');
  const secure = env.NODE_ENV === 'production' || sameSite === 'none';
  const domain = env.COOKIE_DOMAIN.trim() || undefined;
  return { sameSite, secure, ...(domain ? { domain } : {}) };
}
