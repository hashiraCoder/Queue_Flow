export interface CounterWorkloadInput {
  counterId: string;
  status: 'AVAILABLE' | 'BUSY' | 'BREAK' | 'OFFLINE';
  breakRequested: boolean;
  activeTicket?: {
    status: 'CALLED' | 'SERVING';
    calledAtMs?: number | null;
    servingStartedAtMs?: number | null;
    noShowDeadlineAtMs?: number | null;
  } | null;
}

export interface WaitingTicketInput {
  id: string;
  arrivalSequence: number;
}

export interface TicketEtaEstimate {
  ticketId: string;
  estimatedServiceAt: Date | null;
  estimatedWaitSeconds: number | null;
  rangeMinSeconds: number | null;
  rangeMaxSeconds: number | null;
}

export interface QueueEtaBatchResult {
  queueVersion: number;
  calculatedAt: Date;
  eligibleCounterCount: number;
  queuePausedNoCounters: boolean;
  estimates: TicketEtaEstimate[];
}

export interface EtaEngineOptions {
  /** Fallback fraction of expected service duration when an active service exceeds its mean (default 0.25). */
  delayedServiceFallbackRatio?: number;
  /** Minimum fallback residual in seconds when an active service exceeds its mean (default 30s). */
  minDelayedResidualSeconds?: number;
  /** Default grace period in seconds if a CALLED ticket lacks an explicit noShowDeadlineAt (default 180s). */
  defaultGraceSeconds?: number;
  /** Optional historical MAE in seconds to calibrate symmetric prediction intervals. */
  predictionMaeSeconds?: number | null;
}

/**
 * Updates Exponentially Weighted Moving Average (EWMA) for completed service duration.
 * S_new = alpha * observed + (1 - alpha) * S_previous
 * Only COMPLETED tickets should feed into this function (exclude CANCELLED, ABORTED, NO_SHOW).
 */
export function updateEwmaDuration(
  previousDurationSeconds: number,
  observedDurationSeconds: number,
  alpha = 0.2,
): number {
  if (alpha <= 0 || alpha >= 1) {
    throw new RangeError('EWMA alpha must be strictly between 0 and 1');
  }
  const safeObserved = Math.max(1, observedDurationSeconds);
  const safePrevious = Math.max(1, previousDurationSeconds);
  return alpha * safeObserved + (1 - alpha) * safePrevious;
}

interface CounterHeapNode {
  availableAtMs: number;
  counterId: string;
}

/**
 * Binary min-heap ordered by earliest projected counter availability timestamp (ms).
 * O(C) Floyd heapify and O(log C) root replacement.
 */
export class CounterAvailabilityMinHeap {
  private readonly heap: CounterHeapNode[];

  constructor(nodes: CounterHeapNode[] = []) {
    this.heap = [...nodes];
    for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i -= 1) {
      this.siftDown(i);
    }
  }

  get size(): number {
    return this.heap.length;
  }

  peek(): CounterHeapNode | undefined {
    return this.heap[0];
  }

  push(node: CounterHeapNode): void {
    this.heap.push(node);
    this.siftUp(this.heap.length - 1);
  }

  popMin(): CounterHeapNode | undefined {
    if (this.heap.length === 0) return undefined;
    const min = this.heap[0]!;
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return min;
  }

  /** Replaces the root node and sifts down in a single pass. */
  replaceRoot(nextNode: CounterHeapNode): CounterHeapNode {
    const prev = this.heap[0]!;
    this.heap[0] = nextNode;
    this.siftDown(0);
    return prev;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.compare(this.heap[i]!, this.heap[parent]!) < 0) {
        const tmp = this.heap[i]!;
        this.heap[i] = this.heap[parent]!;
        this.heap[parent] = tmp;
        i = parent;
      } else {
        break;
      }
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const n = this.heap.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;

      if (left < n && this.compare(this.heap[left]!, this.heap[smallest]!) < 0) {
        smallest = left;
      }
      if (right < n && this.compare(this.heap[right]!, this.heap[smallest]!) < 0) {
        smallest = right;
      }
      if (smallest === i) break;

      const tmp = this.heap[i]!;
      this.heap[i] = this.heap[smallest]!;
      this.heap[smallest] = tmp;
      i = smallest;
    }
  }

  private compare(a: CounterHeapNode, b: CounterHeapNode): number {
    if (a.availableAtMs !== b.availableAtMs) {
      return a.availableAtMs - b.availableAtMs;
    }
    return a.counterId < b.counterId ? -1 : a.counterId > b.counterId ? 1 : 0;
  }
}

export function projectCounterAvailabilityMs(
  counter: CounterWorkloadInput,
  nowMs: number,
  expectedServiceDurationSeconds: number,
  options: EtaEngineOptions = {},
): number | null {
  if (counter.status === 'OFFLINE' || counter.status === 'BREAK') {
    return null;
  }

  // A busy counter that requested a break will finish its current ticket then go unavailable
  if (counter.breakRequested) {
    return null;
  }

  if (counter.status === 'AVAILABLE' && !counter.activeTicket) {
    return nowMs;
  }

  const expectedMs = Math.max(1, expectedServiceDurationSeconds) * 1000;
  const delayedRatio = options.delayedServiceFallbackRatio ?? 0.25;
  const minResidualMs = (options.minDelayedResidualSeconds ?? 30) * 1000;
  const defaultGraceMs = (options.defaultGraceSeconds ?? 180) * 1000;

  const active = counter.activeTicket;
  if (!active) {
    return nowMs;
  }

  if (active.status === 'CALLED') {
    const remainingGraceMs =
      active.noShowDeadlineAtMs !== undefined && active.noShowDeadlineAtMs !== null
        ? Math.max(0, active.noShowDeadlineAtMs - nowMs)
        : defaultGraceMs;
    // Assume customer arrives within remaining grace window, then requires service duration
    return nowMs + Math.min(remainingGraceMs, defaultGraceMs) + expectedMs;
  }

  // SERVING: estimate residual duration using elapsed service time
  const startedAtMs = active.servingStartedAtMs ?? nowMs;
  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  if (elapsedMs < expectedMs) {
    return nowMs + (expectedMs - elapsedMs);
  }

  // Delayed active service: never report 0 residual just because elapsed > mean
  const conservativeFallbackMs = Math.max(minResidualMs, Math.round(expectedMs * delayedRatio));
  return nowMs + conservativeFallbackMs;
}

/**
 * Computes waiting-time ETAs for an entire queue in O(C + N log C) time and O(C) auxiliary space.
 * Returns null ETAs when zero eligible counters are available.
 */
export function computeQueueEtas(params: {
  nowMs: number;
  queueVersion: number;
  expectedServiceDurationSeconds: number;
  counters: CounterWorkloadInput[];
  waitingTickets: WaitingTicketInput[];
  options?: EtaEngineOptions;
}): QueueEtaBatchResult {
  const calculatedAt = new Date(params.nowMs);
  const serviceDurationMs = Math.max(1, params.expectedServiceDurationSeconds) * 1000;
  const maeSec =
    params.options?.predictionMaeSeconds !== undefined &&
    params.options?.predictionMaeSeconds !== null &&
    params.options.predictionMaeSeconds > 0
      ? Math.round(params.options.predictionMaeSeconds)
      : null;

  const initialNodes: CounterHeapNode[] = [];
  for (const counter of params.counters) {
    const availableAtMs = projectCounterAvailabilityMs(
      counter,
      params.nowMs,
      params.expectedServiceDurationSeconds,
      params.options,
    );
    if (availableAtMs !== null) {
      initialNodes.push({ availableAtMs, counterId: counter.counterId });
    }
  }

  if (initialNodes.length === 0) {
    return {
      queueVersion: params.queueVersion,
      calculatedAt,
      eligibleCounterCount: 0,
      queuePausedNoCounters: true,
      estimates: params.waitingTickets.map((t) => ({
        ticketId: t.id,
        estimatedServiceAt: null,
        estimatedWaitSeconds: null,
        rangeMinSeconds: null,
        rangeMaxSeconds: null,
      })),
    };
  }

  const heap = new CounterAvailabilityMinHeap(initialNodes);
  const estimates: TicketEtaEstimate[] = new Array(params.waitingTickets.length);

  for (let i = 0; i < params.waitingTickets.length; i += 1) {
    const ticket = params.waitingTickets[i]!;
    const earliest = heap.peek()!;
    const availableAtMs = earliest.availableAtMs;
    const waitSeconds = Math.max(0, Math.round((availableAtMs - params.nowMs) / 1000));

    estimates[i] = {
      ticketId: ticket.id,
      estimatedServiceAt: new Date(availableAtMs),
      estimatedWaitSeconds: waitSeconds,
      rangeMinSeconds: maeSec !== null ? Math.max(0, waitSeconds - maeSec) : null,
      rangeMaxSeconds: maeSec !== null ? waitSeconds + maeSec : null,
    };

    heap.replaceRoot({
      availableAtMs: availableAtMs + serviceDurationMs,
      counterId: earliest.counterId,
    });
  }

  return {
    queueVersion: params.queueVersion,
    calculatedAt,
    eligibleCounterCount: initialNodes.length,
    queuePausedNoCounters: false,
    estimates,
  };
}
