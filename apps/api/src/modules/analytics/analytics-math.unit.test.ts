import { describe, expect, it } from 'vitest';
import {
  computeCapacityRecommendation,
  computeMean,
  computePercentile,
  computeRate,
} from './analytics-math.js';

describe('Phase 8 Analytics Math & Deterministic Capacity', () => {
  it('computes continuous percentiles matching PostgreSQL PERCENTILE_CONT', () => {
    expect(computePercentile([], 50)).toBeNull();
    expect(computePercentile([120], 95)).toBe(120);

    const sample = [60, 120, 180, 240, 600];
    expect(computePercentile(sample, 50)).toBe(180);
    // rank = 0.9 * (5 - 1) = 3.6 -> 240 + 0.6 * (600 - 240) = 456
    expect(computePercentile(sample, 90)).toBe(456);
    // rank = 0.95 * 4 = 3.8 -> 240 + 0.8 * 360 = 528
    expect(computePercentile(sample, 95)).toBe(528);
  });

  it('computes safe means and rates without dividing by zero', () => {
    expect(computeMean([])).toBeNull();
    expect(computeMean([100, 200, 300])).toBe(200);
    expect(computeRate(3, 0)).toBeNull();
    expect(computeRate(3, 4)).toBe(0.75);
  });

  it('flags SETUP_REQUIRED when no eligible counters are configured', () => {
    const result = computeCapacityRecommendation({
      totalJoinedInWindow: 0,
      windowHours: 8,
      avgServiceDurationSeconds: 300,
      eligibleCountersCount: 0,
      onlineCountersCount: 0,
      targetUtilization: 0.8,
    });

    expect(result.status).toBe('SETUP_REQUIRED');
    expect(result.recommendedCounters).toBe(0);
  });

  it('flags UNAVAILABLE when eligible counters exist but none are online and no arrivals exist', () => {
    const result = computeCapacityRecommendation({
      totalJoinedInWindow: 0,
      windowHours: 8,
      avgServiceDurationSeconds: 300,
      eligibleCountersCount: 2,
      onlineCountersCount: 0,
      targetUtilization: 0.8,
    });

    expect(result.status).toBe('UNAVAILABLE');
  });

  it('flags INSUFFICIENT_DATA when counters are online but no arrivals exist yet', () => {
    const result = computeCapacityRecommendation({
      totalJoinedInWindow: 0,
      windowHours: 8,
      avgServiceDurationSeconds: 300,
      eligibleCountersCount: 2,
      onlineCountersCount: 1,
      targetUtilization: 0.8,
    });

    expect(result.status).toBe('INSUFFICIENT_DATA');
  });

  it('flags OVERLOADED when offered load exceeds target utilization', () => {
    // 180 arrivals in 3 hours = 60/hr = 1/min; avg duration 300s (5m) -> Erlang load = 5.0
    // With 4 counters: utilization = 5/4 = 1.25; recommended = ceil(5 / 0.8) = 7 counters
    const result = computeCapacityRecommendation({
      totalJoinedInWindow: 180,
      windowHours: 3,
      avgServiceDurationSeconds: 300,
      eligibleCountersCount: 4,
      onlineCountersCount: 4,
      targetUtilization: 0.8,
    });

    expect(result.arrivalRatePerHour).toBe(60);
    expect(result.offeredLoadErlangs).toBe(5);
    expect(result.utilizationRatio).toBe(1.25);
    expect(result.recommendedCounters).toBe(7);
    expect(result.status).toBe('OVERLOADED');
  });

  it('flags OPTIMAL when counters match target Erlang load', () => {
    // 60 arrivals in 2 hours = 30/hr; avg duration 240s -> offered load = 2.0
    // With 3 counters: utilization = 2/3 = 0.6667 <= 0.8; recommended = ceil(2 / 0.8) = 3
    const result = computeCapacityRecommendation({
      totalJoinedInWindow: 60,
      windowHours: 2,
      avgServiceDurationSeconds: 240,
      eligibleCountersCount: 3,
      targetUtilization: 0.8,
    });

    expect(result.offeredLoadErlangs).toBe(2);
    expect(result.utilizationRatio).toBe(0.6667);
    expect(result.recommendedCounters).toBe(3);
    expect(result.status).toBe('OPTIMAL');
  });

  it('flags OVER_PROVISIONED when multiple eligible counters have very low utilization', () => {
    // 10 arrivals in 10 hours = 1/hr; avg duration 300s -> offered load = 0.0833
    // With 4 counters: utilization = 0.0208 < 0.35 and recommended = 1 < 4
    const result = computeCapacityRecommendation({
      totalJoinedInWindow: 10,
      windowHours: 10,
      avgServiceDurationSeconds: 300,
      eligibleCountersCount: 4,
      targetUtilization: 0.8,
    });

    expect(result.recommendedCounters).toBe(1);
    expect(result.status).toBe('OVER_PROVISIONED');
  });
});
