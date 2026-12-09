import type { Role } from '@queueflow/shared-types';
import { ROLES } from '@queueflow/shared-types';

export function formatRoleLabel(role: Role | string | null | undefined): string {
  switch (role) {
    case ROLES.PLATFORM_SUPER_ADMIN:
      return 'Platform Admin';
    case ROLES.ORGANIZATION_OWNER:
      return 'Owner';
    case ROLES.BRANCH_MANAGER:
      return 'Branch Manager';
    case ROLES.COUNTER_OPERATOR:
      return 'Counter Operator';
    case ROLES.CUSTOMER:
      return 'Customer';
    default:
      return role ? String(role).replace(/_/g, ' ') : 'Member';
  }
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
    return '—';
  }
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded < 60) {
    return `${rounded}s`;
  }
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function formatEtaMinutes(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
    return 'Unavailable';
  }
  if (seconds <= 30) {
    return 'Next up';
  }
  return `~${Math.max(1, Math.round(seconds / 60))} min`;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatServiceFee(
  priceMinor: number | null | undefined,
  currency = 'INR',
): string | null {
  if (priceMinor === null || priceMinor === undefined) return null;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(priceMinor / 100);
  } catch {
    return `${currency} ${(priceMinor / 100).toFixed(2)}`;
  }
}

export function slugifyInput(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
