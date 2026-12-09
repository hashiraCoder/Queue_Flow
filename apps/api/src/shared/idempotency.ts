import { ERROR_CODES } from '@queueflow/shared-types';
import type { Prisma } from '../generated/prisma/client.js';
import { runInTransaction } from '../infrastructure/database/prisma.js';
import type { AuthContext } from '../middleware/auth.js';
import { sha256Hex } from './crypto.js';
import { AppError } from './errors.js';

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    if (obj[key] !== undefined) {
      sorted[key] = canonicalize(obj[key]);
    }
  }
  return sorted;
}

export function canonicalJsonHash(payload: unknown): string {
  return sha256Hex(JSON.stringify(canonicalize(payload)));
}

export function getActorIdentity(auth: AuthContext): string {
  if (auth.actorType === 'user' && auth.user) {
    return `user:${auth.user.id}`;
  }
  if (auth.actorType === 'guest' && auth.guest) {
    return `guest:${auth.guest.id}`;
  }
  throw AppError.unauthorized();
}

export interface IdempotentResult<T> {
  statusCode: number;
  body: T;
  replayed: boolean;
}

export async function executeIdempotentTransaction<T extends object>(params: {
  actorIdentity: string;
  endpoint: string;
  idempotencyKey: string | undefined;
  payload: unknown;
  ttlHours?: number;
  run: (tx: Prisma.TransactionClient) => Promise<{ statusCode: number; body: T }>;
}): Promise<IdempotentResult<T>> {
  const key = params.idempotencyKey?.trim();
  if (!key) {
    const result = await runInTransaction((tx) => params.run(tx));
    return { ...result, replayed: false };
  }

  if (key.length > 128) {
    throw AppError.badRequest('Idempotency-Key must be at most 128 characters');
  }

  const requestHash = canonicalJsonHash(params.payload);
  const lockKey = `${params.actorIdentity}:${params.endpoint}:${key}`;
  const expiresAt = new Date(Date.now() + (params.ttlHours ?? 24) * 3600_000);

  return runInTransaction(async (tx) => {
    // Transaction-scoped advisory lock serializes duplicate concurrent requests with the same key
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const existing = await tx.idempotencyKey.findUnique({
      where: {
        actorIdentity_endpoint_idempotencyKey: {
          actorIdentity: params.actorIdentity,
          endpoint: params.endpoint,
          idempotencyKey: key,
        },
      },
    });

    if (existing && existing.expiresAt.getTime() > Date.now()) {
      if (existing.requestHash !== requestHash) {
        throw AppError.conflict(
          ERROR_CODES.CONFLICT_IDEMPOTENCY,
          'Idempotency-Key was already used with a different request payload',
        );
      }
      return {
        statusCode: existing.responseStatus,
        body: existing.responseBody as T,
        replayed: true,
      };
    }

    if (existing) {
      await tx.idempotencyKey.delete({ where: { id: existing.id } });
    }

    const result = await params.run(tx);

    await tx.idempotencyKey.create({
      data: {
        actorIdentity: params.actorIdentity,
        endpoint: params.endpoint,
        idempotencyKey: key,
        requestHash,
        responseStatus: result.statusCode,
        responseBody: result.body as Prisma.InputJsonValue,
        expiresAt,
      },
    });

    return { ...result, replayed: false };
  });
}
