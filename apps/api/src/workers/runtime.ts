import type { PgBoss } from 'pg-boss';
import {
  createPgBossJobScheduler,
  createStartedPgBoss,
  JOB_QUEUES,
  type JobScheduler,
  type NoShowJobPayload,
} from '../infrastructure/jobs/boss.js';
import {
  createDebouncedEtaScheduler,
  createEstimationService,
  type EtaScheduler,
} from '../modules/estimation/estimation.service.js';
import type { OutboxDispatcher } from '../modules/outbox/outbox-dispatcher.js';
import { logger } from '../shared/logger.js';
import { aggregateRecentDailyMetrics } from './metrics-handler.js';
import { processNoShowDeadline } from './no-show-handler.js';
import { cleanupExpiredRecords, reconcileOverdueNoShows } from './reconcile-handler.js';

export interface WorkerRuntime {
  boss: PgBoss;
  scheduler: JobScheduler;
  etaScheduler: EtaScheduler;
  stop(): Promise<void>;
}

export async function startWorkerRuntime(params: {
  databaseUrl: string;
  outboxDispatcher?: OutboxDispatcher;
  outboxPollIntervalMs?: number;
  etaReconcileIntervalMs?: number;
}): Promise<WorkerRuntime> {
  const boss = await createStartedPgBoss(params.databaseUrl);
  const scheduler = createPgBossJobScheduler(boss);
  const estimationService = createEstimationService();
  const etaScheduler = createDebouncedEtaScheduler(estimationService, {
    outboxDispatcher: params.outboxDispatcher,
  });

  await boss.work<NoShowJobPayload>(JOB_QUEUES.NO_SHOW, { batchSize: 10 }, async (jobs) => {
    for (const job of jobs) {
      const outcome = await processNoShowDeadline(job.data, params.outboxDispatcher);
      if (outcome === 'marked_no_show') {
        void estimationService.reconcileActiveQueues(params.outboxDispatcher);
      }
    }
  });

  await boss.work(JOB_QUEUES.RECONCILE_OVERDUE, { batchSize: 1 }, async () => {
    await reconcileOverdueNoShows(params.outboxDispatcher);
    await estimationService.reconcileActiveQueues(params.outboxDispatcher);
    await params.outboxDispatcher?.drainPending();
  });

  await boss.work(JOB_QUEUES.CLEANUP, { batchSize: 1 }, async () => {
    await cleanupExpiredRecords();
  });

  await boss.work(JOB_QUEUES.DAILY_METRICS, { batchSize: 1 }, async () => {
    await aggregateRecentDailyMetrics();
  });

  await boss.schedule(JOB_QUEUES.RECONCILE_OVERDUE, '* * * * *');
  await boss.schedule(JOB_QUEUES.CLEANUP, '0 * * * *');
  await boss.schedule(JOB_QUEUES.DAILY_METRICS, '15 * * * *');

  // Startup recovery: dispatch unpublished outbox events, resolve overdue no-shows, reconcile ETAs
  await params.outboxDispatcher?.drainPending();
  await reconcileOverdueNoShows(params.outboxDispatcher);
  await estimationService.reconcileActiveQueues(params.outboxDispatcher);

  const pollTimer =
    params.outboxDispatcher && (params.outboxPollIntervalMs ?? 500) > 0
      ? setInterval(() => {
          params.outboxDispatcher?.trigger();
        }, params.outboxPollIntervalMs ?? 500)
      : null;
  pollTimer?.unref();

  const etaReconcileTimer =
    (params.etaReconcileIntervalMs ?? 45_000) > 0
      ? setInterval(() => {
          void estimationService.reconcileActiveQueues(params.outboxDispatcher);
        }, params.etaReconcileIntervalMs ?? 45_000)
      : null;
  etaReconcileTimer?.unref();

  logger.info('QueueFlow pg-boss workers, ETA reconciliation & outbox started');

  return {
    boss,
    scheduler,
    etaScheduler,
    async stop() {
      etaScheduler.stop();
      if (pollTimer) clearInterval(pollTimer);
      if (etaReconcileTimer) clearInterval(etaReconcileTimer);
      await boss.stop({ graceful: true, timeout: 10_000 });
    },
  };
}
