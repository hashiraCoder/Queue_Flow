import { describe, expect, it } from 'vitest';
import {
  computeQueueEtas,
  CounterAvailabilityMinHeap,
  projectCounterAvailabilityMs,
  updateEwmaDuration,
} from './eta-engine.js';

describe('Adaptive ETA Engine (EWMA + Min-Heap)', () => {
  it('computes EWMA accurately per specification example (5m initial, alpha 0.2, 8m observed -> 5.6m)', () => {
    const updated = updateEwmaDuration(300, 480, 0.2);
    expect(updated).toBeCloseTo(336, 5); // 5.6 minutes = 336 seconds
  });

  it('reproduces the PDF worked example with 3 counters and 6 waiting tickets', () => {
    // Counter 1 free in 2 min, Counter 2 free in 5 min, Counter 3 free in 1 min; service duration 4 min
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const serviceSec = 240; // 4 min

    const result = computeQueueEtas({
      nowMs,
      queueVersion: 42,
      expectedServiceDurationSeconds: serviceSec,
      counters: [
        {
          counterId: 'counter-1',
          status: 'BUSY',
          breakRequested: false,
          activeTicket: { status: 'SERVING', servingStartedAtMs: nowMs - 120_000 }, // 2 min left
        },
        {
          counterId: 'counter-2',
          status: 'AVAILABLE',
          breakRequested: false,
          // Simulate free in 5 min via active SERVING started -? No, use CALLED or custom test:
          // Actually elapsed 0 with 4m -> 4m; to match 5 min exactly use 5-min duration or CALLED grace 1m + 4m!
          activeTicket: {
            status: 'CALLED',
            noShowDeadlineAtMs: nowMs + 60_000, // 1 min grace + 4 min service = 5 min
          },
        },
        {
          counterId: 'counter-3',
          status: 'BUSY',
          breakRequested: false,
          activeTicket: { status: 'SERVING', servingStartedAtMs: nowMs - 180_000 }, // 1 min left
        },
      ],
      waitingTickets: [
        { id: 'A-101', arrivalSequence: 1 },
        { id: 'A-102', arrivalSequence: 2 },
        { id: 'A-103', arrivalSequence: 3 },
        { id: 'A-104', arrivalSequence: 4 },
        { id: 'A-105', arrivalSequence: 5 },
        { id: 'A-106', arrivalSequence: 6 },
      ],
    });

    expect(result.eligibleCounterCount).toBe(3);
    expect(result.queuePausedNoCounters).toBe(false);
    // Projected waiting times from PDF page 10: 1m, 2m, 5m, 5m, 6m, 9m -> [60, 120, 300, 300, 360, 540]s
    expect(result.estimates.map((e) => e.estimatedWaitSeconds)).toEqual([
      60, 120, 300, 300, 360, 540,
    ]);
  });

  it('returns null ETAs when zero eligible counters are available (never fabricates 0)', () => {
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const result = computeQueueEtas({
      nowMs,
      queueVersion: 5,
      expectedServiceDurationSeconds: 300,
      counters: [
        { counterId: 'c1', status: 'OFFLINE', breakRequested: false },
        { counterId: 'c2', status: 'BREAK', breakRequested: false },
        {
          counterId: 'c3',
          status: 'BUSY',
          breakRequested: true, // Finishing current ticket, then going on break
          activeTicket: { status: 'SERVING', servingStartedAtMs: nowMs - 60_000 },
        },
      ],
      waitingTickets: [
        { id: 't1', arrivalSequence: 1 },
        { id: 't2', arrivalSequence: 2 },
      ],
    });

    expect(result.eligibleCounterCount).toBe(0);
    expect(result.queuePausedNoCounters).toBe(true);
    expect(result.estimates.every((e) => e.estimatedWaitSeconds === null)).toBe(true);
    expect(result.estimates.every((e) => e.estimatedServiceAt === null)).toBe(true);
  });

  it('uses conservative fallback rather than zero when active service exceeds expected mean', () => {
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const availableAt = projectCounterAvailabilityMs(
      {
        counterId: 'c1',
        status: 'BUSY',
        breakRequested: false,
        activeTicket: {
          status: 'SERVING',
          servingStartedAtMs: nowMs - 600_000, // 10 min elapsed > 5 min mean
        },
      },
      nowMs,
      300,
      { delayedServiceFallbackRatio: 0.25, minDelayedResidualSeconds: 30 },
    );

    // 25% of 300s = 75s
    expect(availableAt).toBe(nowMs + 75_000);
  });

  it('handles newly opened counters and calibrated MAE intervals', () => {
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const result = computeQueueEtas({
      nowMs,
      queueVersion: 10,
      expectedServiceDurationSeconds: 180,
      counters: [
        { counterId: 'c1', status: 'AVAILABLE', breakRequested: false },
        { counterId: 'c2', status: 'AVAILABLE', breakRequested: false },
      ],
      waitingTickets: [
        { id: 't1', arrivalSequence: 1 },
        { id: 't2', arrivalSequence: 2 },
        { id: 't3', arrivalSequence: 3 },
      ],
      options: { predictionMaeSeconds: 45 },
    });

    expect(result.estimates[0]?.estimatedWaitSeconds).toBe(0);
    expect(result.estimates[1]?.estimatedWaitSeconds).toBe(0);
    expect(result.estimates[2]?.estimatedWaitSeconds).toBe(180);
    expect(result.estimates[2]?.rangeMinSeconds).toBe(135);
    expect(result.estimates[2]?.rangeMaxSeconds).toBe(225);
  });

  it('maintains min-heap ordering invariant under push and replaceRoot', () => {
    const heap = new CounterAvailabilityMinHeap([
      { availableAtMs: 500, counterId: 'c1' },
      { availableAtMs: 100, counterId: 'c2' },
      { availableAtMs: 300, counterId: 'c3' },
    ]);
    expect(heap.peek()?.availableAtMs).toBe(100);
    heap.replaceRoot({ availableAtMs: 400, counterId: 'c2' });
    expect(heap.popMin()?.availableAtMs).toBe(300);
    expect(heap.popMin()?.availableAtMs).toBe(400);
    expect(heap.popMin()?.availableAtMs).toBe(500);
  });
});
