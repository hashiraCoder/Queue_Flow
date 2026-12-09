import { QUEUE_STATUS, type QueueDto, type ServiceDto } from '@queueflow/shared-types';
import { createServiceQueue, transitionQueueState } from './api-client';

/**
 * Returns the most actionable queue for a service, prioritizing OPEN, then PAUSED, then CLOSED.
 */
export function findBestServiceQueue(serviceId: string, queues: QueueDto[]): QueueDto | undefined {
  const matching = queues.filter((q) => q.serviceId === serviceId);
  if (matching.length === 0) return undefined;
  return (
    matching.find((q) => q.status === QUEUE_STATUS.OPEN) ??
    matching.find((q) => q.status === QUEUE_STATUS.PAUSED) ??
    matching[0]
  );
}

/**
 * Opens an existing PAUSED/CLOSED walk-in queue for the service or creates a fresh OPEN queue.
 */
export async function ensureServiceQueueOpen(
  service: Pick<ServiceDto, 'id' | 'name'>,
  queues: QueueDto[],
): Promise<QueueDto> {
  const existing = findBestServiceQueue(service.id, queues);
  if (!existing) {
    const res = await createServiceQueue(service.id, { name: `${service.name} Queue` });
    return res.queue;
  }
  if (existing.status === QUEUE_STATUS.OPEN) {
    return existing;
  }
  if (existing.status === QUEUE_STATUS.PAUSED) {
    const res = await transitionQueueState(existing.id, 'resume');
    return res.queue;
  }
  const res = await transitionQueueState(existing.id, 'open');
  return res.queue;
}
