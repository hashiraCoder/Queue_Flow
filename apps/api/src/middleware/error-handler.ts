import { ERROR_CODES, type ApiErrorBody } from '@queueflow/shared-types';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../shared/errors.js';
import { logger } from '../shared/logger.js';

const DB_UNAVAILABLE_CODES = new Set([
  'P1001', // Can't reach database server
  'P1002', // Database server timed out
  'P1008', // Operations timed out
  'P1017', // Server closed the connection
  'P2024', // Timed out fetching a new connection from the pool
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08006', // connection_failure
]);

export function isDatabaseUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as {
    name?: string;
    code?: string;
    cause?: unknown;
    errors?: unknown[];
  };

  if (candidate.name === 'PrismaClientInitializationError') {
    return true;
  }

  if (typeof candidate.code === 'string' && DB_UNAVAILABLE_CODES.has(candidate.code)) {
    return true;
  }

  if (Array.isArray(candidate.errors) && candidate.errors.some(isDatabaseUnavailableError)) {
    return true;
  }

  if (candidate.cause && isDatabaseUnavailableError(candidate.cause)) {
    return true;
  }

  return false;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';

  if (err instanceof ZodError) {
    const body: ApiErrorBody = {
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Request validation failed',
        requestId,
        details: {
          issues: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      },
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.details ? { details: err.details } : {}),
      },
    };
    if (err.statusCode >= 500) {
      logger.error({ requestId, err, path: req.path, method: req.method }, err.message);
    }
    res.status(err.statusCode).json(body);
    return;
  }

  if (isDatabaseUnavailableError(err)) {
    const dbErr = AppError.databaseUnavailable(err);
    logger.error({ requestId, err, path: req.path, method: req.method }, dbErr.message);
    const body: ApiErrorBody = {
      error: {
        code: dbErr.code,
        message: dbErr.message,
        requestId,
      },
    };
    res.status(503).json(body);
    return;
  }

  logger.error({ requestId, err, path: req.path, method: req.method }, 'Unhandled API error');

  const body: ApiErrorBody = {
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
      requestId,
    },
  };
  res.status(500).json(body);
}

export function notFoundHandler(req: Request, res: Response): void {
  const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';
  const body: ApiErrorBody = {
    error: {
      code: ERROR_CODES.NOT_FOUND,
      message: `Route ${req.method} ${req.originalUrl} not found`,
      requestId,
    },
  };
  res.status(404).json(body);
}
