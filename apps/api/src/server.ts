import http from 'node:http';
import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { disconnectDatabase } from './infrastructure/database/prisma.js';
import type { JobScheduler } from './infrastructure/jobs/boss.js';
import { createSocketGateway } from './infrastructure/realtime/socket-gateway.js';
import type { EtaScheduler } from './modules/estimation/estimation.service.js';
import {
  createOutboxDispatcher,
  type OutboxDispatcher,
} from './modules/outbox/outbox-dispatcher.js';
import { logger } from './shared/logger.js';
import { startWorkerRuntime, type WorkerRuntime } from './workers/runtime.js';

const env = getEnv();

const runtimeRefs: {
  outboxDispatcher?: OutboxDispatcher;
  workerRuntime?: WorkerRuntime;
} = {};

const app = createApp({
  onOutboxCommitted: () => runtimeRefs.outboxDispatcher?.trigger(),
  getJobScheduler: (): JobScheduler | undefined => runtimeRefs.workerRuntime?.scheduler,
  getEtaScheduler: (): EtaScheduler | undefined => runtimeRefs.workerRuntime?.etaScheduler,
});

const httpServer = http.createServer(app);
const socketGateway = createSocketGateway(httpServer);
const outboxDispatcher = createOutboxDispatcher(socketGateway);
runtimeRefs.outboxDispatcher = outboxDispatcher;

let retryTimer: ReturnType<typeof setTimeout> | null = null;
let shuttingDown = false;

async function initializeBackgroundServices(attempt = 1): Promise<void> {
  if (shuttingDown) return;

  try {
    if (env.WORKER_MODE === 'embedded') {
      runtimeRefs.workerRuntime = await startWorkerRuntime({
        databaseUrl: env.DATABASE_URL,
        outboxDispatcher,
      });
    } else {
      await outboxDispatcher.drainPending();
    }
    logger.info({ workerMode: env.WORKER_MODE }, 'Background services initialized cleanly');
  } catch (err) {
    const delayMs = Math.min(30_000, 3_000 * 2 ** Math.min(attempt - 1, 3));
    logger.error(
      { err, attempt, retryInMs: delayMs },
      'PostgreSQL unavailable during background initialization; HTTP server staying up in degraded 503 mode and retrying',
    );
    if (!shuttingDown) {
      retryTimer = setTimeout(() => {
        void initializeBackgroundServices(attempt + 1);
      }, delayMs);
      retryTimer.unref();
    }
  }
}

httpServer.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, workerMode: env.WORKER_MODE },
    'QueueFlow API + Socket.IO listening',
  );
  void initializeBackgroundServices();
});

async function shutdown(signal: string) {
  shuttingDown = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  logger.info({ signal }, 'Shutting down QueueFlow API');
  await runtimeRefs.workerRuntime?.stop();
  await socketGateway.close();
  httpServer.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
