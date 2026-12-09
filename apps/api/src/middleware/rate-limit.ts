import { ERROR_CODES } from '@queueflow/shared-types';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getPool } from '../infrastructure/database/prisma.js';
import { sha256Hex } from '../shared/crypto.js';
import { AppError } from '../shared/errors.js';

export interface RateLimitResult {
  count: number;
  resetAt: Date;
}

export interface RateLimitStore {
  consume(key: string, windowMs: number): Promise<RateLimitResult>;
}

export function createPostgresRateLimitStore(): RateLimitStore {
  return {
    async consume(key: string, windowMs: number): Promise<RateLimitResult> {
      const pool = getPool();
      const sql = `
        INSERT INTO rate_limit_buckets (key, count, window_start, expires_at)
        VALUES ($1, 1, NOW(), NOW() + ($2::double precision * INTERVAL '1 millisecond'))
        ON CONFLICT (key) DO UPDATE
        SET
          count = CASE
            WHEN rate_limit_buckets.expires_at <= NOW() THEN 1
            ELSE rate_limit_buckets.count + 1
          END,
          window_start = CASE
            WHEN rate_limit_buckets.expires_at <= NOW() THEN NOW()
            ELSE rate_limit_buckets.window_start
          END,
          expires_at = CASE
            WHEN rate_limit_buckets.expires_at <= NOW()
              THEN NOW() + ($2::double precision * INTERVAL '1 millisecond')
            ELSE rate_limit_buckets.expires_at
          END
        RETURNING count, expires_at;
      `;
      try {
        const result = await pool.query<{ count: number; expires_at: Date }>(sql, [key, windowMs]);
        const row = result.rows[0];
        if (!row) {
          throw new Error('Rate limit upsert returned no rows');
        }
        return { count: Number(row.count), resetAt: new Date(row.expires_at) };
      } catch (err) {
        throw AppError.databaseUnavailable(err);
      }
    },
  };
}

export interface RateLimitOptions {
  namespace: string;
  maxRequests: number;
  windowMs: number;
  keyExtractor?: (req: Request) => string;
  store?: RateLimitStore;
}

export function createRateLimitMiddleware(options: RateLimitOptions): RequestHandler {
  const store = options.store ?? createPostgresRateLimitStore();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawIdentifier = options.keyExtractor
      ? options.keyExtractor(req)
      : (req.ip ?? req.socket.remoteAddress ?? 'unknown');
    const bucketKey = `${options.namespace}:${sha256Hex(rawIdentifier)}`;

    const { count, resetAt } = await store.consume(bucketKey, options.windowMs);
    const remaining = Math.max(0, options.maxRequests - count);
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (count > options.maxRequests) {
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new AppError({
          statusCode: 429,
          code: ERROR_CODES.RATE_LIMITED,
          message: 'Too many requests. Please wait before retrying.',
          details: { retryAfterSeconds },
        }),
      );
      return;
    }

    next();
  };
}
