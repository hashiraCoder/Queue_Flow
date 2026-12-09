import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { getEnv } from '../../config/env.js';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { logger } from '../../shared/logger.js';

export type DbClient = PrismaClient | Prisma.TransactionClient;

let poolInstance: pg.Pool | null = null;
let prismaInstance: PrismaClient | null = null;

export function getPool(): pg.Pool {
  if (!poolInstance) {
    const env = getEnv();
    poolInstance = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
    poolInstance.on('error', (err) => {
      logger.error({ err }, 'Unexpected PostgreSQL pool error');
    });
  }
  return poolInstance;
}

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    const adapter = new PrismaPg(getPool());
    prismaInstance = new PrismaClient({ adapter });
  }
  return prismaInstance;
}

export async function checkDatabaseReadiness(): Promise<boolean> {
  try {
    await getPool().query('SELECT 1');
    return true;
  } catch (err) {
    logger.warn({ err }, 'Database readiness check failed');
    return false;
  }
}

const TRANSIENT_PG_CODES = new Set(['40001', '40P01']);

function extractPgCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null) {
    const rec = error as Record<string, unknown>;
    if (typeof rec.code === 'string') return rec.code;
    if (typeof rec.cause === 'object' && rec.cause !== null) {
      return extractPgCode(rec.cause);
    }
  }
  return undefined;
}

export interface TransactionOptions {
  maxRetries?: number;
  maxWaitMs?: number;
  timeoutMs?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * Executes a unit of work inside a PostgreSQL transaction with bounded retry + jitter
 * for transient serialization (40001) or deadlock (40P01) conflicts.
 * Never perform external HTTP, Socket.IO, or third-party calls inside fn.
 */
export async function runInTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? 3;
  const maxWaitMs = options.maxWaitMs ?? 15_000;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const prisma = getPrisma();

  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      return await prisma.$transaction(fn, {
        maxWait: maxWaitMs,
        timeout: timeoutMs,
        ...(options.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
      });
    } catch (err) {
      const pgCode = extractPgCode(err);
      if (pgCode && TRANSIENT_PG_CODES.has(pgCode) && attempt <= maxRetries) {
        const backoffMs = Math.min(200, 15 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 25);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        continue;
      }
      throw err;
    }
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
