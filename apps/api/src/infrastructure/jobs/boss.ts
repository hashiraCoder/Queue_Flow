import { PgBoss } from 'pg-boss';
import { logger } from '../../shared/logger.js';

export const JOB_QUEUES = {
  DEAD_LETTER: 'queueflow.dlq',
  NO_SHOW: 'queueflow.no-show',
  RECONCILE_OVERDUE: 'queueflow.reconcile-overdue',
  CLEANUP: 'queueflow.cleanup',
  DAILY_METRICS: 'queueflow.daily-metrics',
} as const;

export interface NoShowJobPayload {
  ticketId: string;
  callGeneration: number;
}

export interface JobScheduler {
  scheduleNoShow(payload: NoShowJobPayload, runAt: Date): Promise<void>;
}

export function createNoopJobScheduler(): JobScheduler {
  return {
    async scheduleNoShow() {
      // No-op when worker/boss scheduling is disabled in unit tests
    },
  };
}

export async function createStartedPgBoss(connectionString: string): Promise<PgBoss> {
  const boss = new PgBoss({
    connectionString,
    schedule: true,
    supervise: true,
  });

  boss.on('error', (err) => {
    logger.error({ err }, 'pg-boss error');
  });

  await boss.start();

  // Create DLQ first, then domain queues referencing it
  await boss.createQueue(JOB_QUEUES.DEAD_LETTER, {
    retentionSeconds: 14 * 24 * 3600,
  });

  await boss.createQueue(JOB_QUEUES.NO_SHOW, {
    retryLimit: 3,
    retryDelay: 5,
    retryBackoff: true,
    expireInSeconds: 60,
    deadLetter: JOB_QUEUES.DEAD_LETTER,
  });

  await boss.createQueue(JOB_QUEUES.RECONCILE_OVERDUE, {
    retryLimit: 2,
    retryDelay: 10,
    expireInSeconds: 120,
    deadLetter: JOB_QUEUES.DEAD_LETTER,
  });

  await boss.createQueue(JOB_QUEUES.CLEANUP, {
    retryLimit: 2,
    retryDelay: 30,
    expireInSeconds: 300,
    deadLetter: JOB_QUEUES.DEAD_LETTER,
  });

  await boss.createQueue(JOB_QUEUES.DAILY_METRICS, {
    retryLimit: 2,
    retryDelay: 30,
    expireInSeconds: 300,
    deadLetter: JOB_QUEUES.DEAD_LETTER,
  });

  return boss;
}

export function createPgBossJobScheduler(boss: PgBoss): JobScheduler {
  return {
    async scheduleNoShow(payload: NoShowJobPayload, runAt: Date): Promise<void> {
      try {
        await boss.sendAfter(
          JOB_QUEUES.NO_SHOW,
          payload,
          {
            singletonKey: `${payload.ticketId}:${payload.callGeneration}`,
            retryLimit: 3,
            retryDelay: 5,
            retryBackoff: true,
            expireInSeconds: 60,
          },
          runAt,
        );
      } catch (err) {
        // Non-fatal: overdue reconciliation catches missed no-show deadlines reliably from PostgreSQL
        logger.warn(
          { err, payload },
          'Failed to enqueue pg-boss no-show job; reconciliation will cover it',
        );
      }
    },
  };
}
