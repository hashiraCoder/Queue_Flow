import { ERROR_CODES, type ErrorCode } from '@queueflow/shared-types';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(params: {
    statusCode: number;
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
    cause?: unknown;
  }) {
    super(params.message, { cause: params.cause });
    this.name = 'AppError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.details = params.details;
  }

  static badRequest(message: string, details?: Record<string, unknown>): AppError {
    return new AppError({
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message,
      details,
    });
  }

  static unauthorized(message = 'Authentication required'): AppError {
    return new AppError({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
      message,
    });
  }

  static forbidden(message = 'Insufficient permissions'): AppError {
    return new AppError({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
      message,
    });
  }

  static notFound(message = 'Resource not found'): AppError {
    return new AppError({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
      message,
    });
  }

  static conflict(code: ErrorCode, message: string, details?: Record<string, unknown>): AppError {
    return new AppError({
      statusCode: 409,
      code,
      message,
      details,
    });
  }

  static databaseUnavailable(cause?: unknown): AppError {
    return new AppError({
      statusCode: 503,
      code: ERROR_CODES.DATABASE_UNAVAILABLE,
      message: 'Authoritative database is currently unavailable',
      cause,
    });
  }
}
