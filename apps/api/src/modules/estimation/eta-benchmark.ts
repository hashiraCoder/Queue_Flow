import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { computeQueueEtas, type CounterWorkloadInput } from './eta-engine.js';

export interface EtaBenchmarkRow {
  ticketCount: number;
  counterCount: number;
  iterations: number;
  minMs: number;
  medianMs: number;
  p95Ms: number;
  meanMs: number;
}

export function runSyntheticEtaBenchmarks(
  sizes: number[] = [10, 100, 1000, 10000],
  counterCount = 5,
  iterations = 25,
): EtaBenchmarkRow[] {
  const nowMs = Date.UTC(2026, 11, 7, 12, 0, 0);
  const counters: CounterWorkloadInput[] = Array.from({ length: counterCount }, (_, i) => ({
    counterId: `counter-${i + 1}`,
    status: i % 2 === 0 ? 'BUSY' : 'AVAILABLE',
    breakRequested: false,
    activeTicket:
      i % 2 === 0 ? { status: 'SERVING', servingStartedAtMs: nowMs - (i + 1) * 45_000 } : null,
  }));

  // Warmup JIT
  const warmupTickets = Array.from({ length: 500 }, (_, i) => ({
    id: `warmup-${i}`,
    arrivalSequence: i + 1,
  }));
  for (let w = 0; w < 5; w += 1) {
    computeQueueEtas({
      nowMs,
      queueVersion: 1,
      expectedServiceDurationSeconds: 300,
      counters,
      waitingTickets: warmupTickets,
    });
  }

  const results: EtaBenchmarkRow[] = [];

  for (const ticketCount of sizes) {
    const waitingTickets = Array.from({ length: ticketCount }, (_, i) => ({
      id: `ticket-${i + 1}`,
      arrivalSequence: i + 1,
    }));

    const samples: number[] = [];
    for (let it = 0; it < iterations; it += 1) {
      const start = performance.now();
      computeQueueEtas({
        nowMs,
        queueVersion: it + 1,
        expectedServiceDurationSeconds: 300,
        counters,
        waitingTickets,
      });
      samples.push(performance.now() - start);
    }

    samples.sort((a, b) => a - b);
    const sum = samples.reduce((acc, v) => acc + v, 0);
    const p95Idx = Math.min(samples.length - 1, Math.floor(samples.length * 0.95));

    results.push({
      ticketCount,
      counterCount,
      iterations,
      minMs: Number(samples[0]!.toFixed(4)),
      medianMs: Number(samples[Math.floor(samples.length / 2)]!.toFixed(4)),
      p95Ms: Number(samples[p95Idx]!.toFixed(4)),
      meanMs: Number((sum / samples.length).toFixed(4)),
    });
  }

  return results;
}

const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href.toLowerCase() : '';
if (import.meta.url.toLowerCase() === entryUrl) {
  const rows = runSyntheticEtaBenchmarks();
  console.log(JSON.stringify(rows, null, 2));
}
