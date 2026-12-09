import { getEnv } from './config/env.js';
import { disconnectDatabase } from './infrastructure/database/prisma.js';
import { logger } from './shared/logger.js';
import { startWorkerRuntime, type WorkerRuntime } from './workers/runtime.js';

const env = getEnv();

let runtime: WorkerRuntime | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let shuttingDown = false;

async function startWithRetry(attempt = 1): Promise<void> {
  if (shuttingDown) return;
  try {
    runtime = await startWorkerRuntime({
      databaseUrl: env.DATABASE_URL,
    });
    logger.info('QueueFlow standalone pg-boss worker running');
  } catch (err) {
    const delayMs = Math.min(30_000, 3_000 * 2 ** Math.min(attempt - 1, 3));
    logger.error(
      { err, attempt, retryInMs: delayMs },
      'PostgreSQL unavailable for standalone worker; retrying',
    );
    if (!shuttingDown) {
      retryTimer = setTimeout(() => {
        void startWithRetry(attempt + 1);
      }, delayMs);
      retryTimer.unref();
    }
  }
}

async function shutdown(signal: string) {
  shuttingDown = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  logger.info({ signal }, 'Stopping standalone worker');
  await runtime?.stop();
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void startWithRetry();
