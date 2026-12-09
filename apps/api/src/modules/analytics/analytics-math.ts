import type { CapacityRecommendationStatus } from '@queueflow/shared-types';

/**
 * Computes continuous percentile using linear interpolation matching PostgreSQL PERCENTILE_CONT.
 * Input must be finite numbers; returns null when empty.
 */
export function computePercentile(values: number[], percentile: number): number | null {
  if (values.length === 0) return null;
  if (percentile <= 0) return Math.min(...values);
  if (percentile >= 100) return Math.max(...values);

  const sorted = [...values].sort((a, b) => a - b);
  const first = sorted[0];
  if (first === undefined) return null;
  if (sorted.length === 1) return round2(first);

  const rank = (percentile / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  const weight = rank - lower;
  const loVal = sorted[lower] ?? first;
  const hiVal = sorted[upper] ?? loVal;
  const interpolated = loVal + (hiVal - loVal) * weight;
  return round2(interpolated);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function computeRate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return round4(numerator / denominator);
}

export function computeMean(values: number[]): number | null {
  if (values.length === 0) return null;
  const total = values.reduce((acc, v) => acc + v, 0);
  return round2(total / values.length);
}

export interface CapacityCalculationInput {
  totalJoinedInWindow: number;
  windowHours: number;
  avgServiceDurationSeconds: number;
  eligibleCountersCount: number;
  onlineCountersCount?: number;
  targetUtilization: number;
}

export interface CapacityCalculationResult {
  arrivalRatePerHour: number;
  offeredLoadErlangs: number;
  utilizationRatio: number;
  recommendedCounters: number;
  status: CapacityRecommendationStatus;
}

/**
 * Deterministic capacity staffing formula:
 *   offered_load = (arrivals / seconds) * avg_service_duration_seconds
 *   utilization = offered_load / eligible_counters
 *   recommended_counters = ceil(offered_load / target_utilization)
 *
 * Never reports SETUP_REQUIRED (0 eligible counters) or INSUFFICIENT_DATA as OPTIMAL.
 */
export function computeCapacityRecommendation(
  input: CapacityCalculationInput,
): CapacityCalculationResult {
  const safeHours = Math.max(input.windowHours, 1 / 60);
  const safeDuration = Math.max(input.avgServiceDurationSeconds, 1);
  const targetUtil = Math.min(Math.max(input.targetUtilization, 0.1), 0.99);
  const onlineCounters = input.onlineCountersCount ?? input.eligibleCountersCount;

  const arrivalRatePerHour = input.totalJoinedInWindow / safeHours;
  const arrivalRatePerSecond = arrivalRatePerHour / 3600;
  const offeredLoadErlangs = arrivalRatePerSecond * safeDuration;

  const utilizationRatio =
    input.eligibleCountersCount > 0
      ? offeredLoadErlangs / input.eligibleCountersCount
      : offeredLoadErlangs > 0
        ? 1
        : 0;

  const recommendedCounters =
    offeredLoadErlangs > 0
      ? Math.max(1, Math.ceil(offeredLoadErlangs / targetUtil))
      : input.eligibleCountersCount > 0
        ? 1
        : 0;

  let status: CapacityRecommendationStatus = 'OPTIMAL';
  if (input.eligibleCountersCount === 0) {
    status = 'SETUP_REQUIRED';
  } else if (onlineCounters === 0 && input.totalJoinedInWindow === 0) {
    status = 'UNAVAILABLE';
  } else if (input.totalJoinedInWindow === 0) {
    status = 'INSUFFICIENT_DATA';
  } else if (utilizationRatio > targetUtil || recommendedCounters > input.eligibleCountersCount) {
    status = 'OVERLOADED';
  } else if (
    input.eligibleCountersCount > Math.max(1, recommendedCounters) &&
    utilizationRatio < 0.35
  ) {
    status = 'OVER_PROVISIONED';
  }

  return {
    arrivalRatePerHour: round2(arrivalRatePerHour),
    offeredLoadErlangs: round4(offeredLoadErlangs),
    utilizationRatio: round4(utilizationRatio),
    recommendedCounters,
    status,
  };
}
