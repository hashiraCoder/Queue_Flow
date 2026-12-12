import type { CounterStatus, QueueStatus, TicketStatus } from '@queueflow/shared-types';
import { cn } from '../lib/utils';

type AnyStatus = TicketStatus | QueueStatus | CounterStatus | string;

const STATUS_STYLES: Record<string, string> = {
  WAITING: 'border-[var(--qf-accent)]/25 bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]',
  CALLED:
    'border-[#B95C3D]/30 bg-[#B95C3D]/12 text-[#8F3F24] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#E9A086]',
  SERVING:
    'border-emerald-700/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  COMPLETED:
    'border-emerald-700/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  NO_SHOW:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  CANCELLED: 'border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] text-[var(--qf-text-muted)]',
  ABORTED:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  OPEN: 'border-emerald-700/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  PAUSED:
    'border-[#B95C3D]/30 bg-[#B95C3D]/12 text-[#8F3F24] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#E9A086]',
  CLOSED: 'border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] text-[var(--qf-text-muted)]',
  AVAILABLE:
    'border-emerald-700/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  BUSY: 'border-[#B95C3D]/30 bg-[#B95C3D]/12 text-[#8F3F24] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#E9A086]',
  BREAK:
    'border-[#B95C3D]/30 bg-[#B95C3D]/12 text-[#8F3F24] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#E9A086]',
  OFFLINE: 'border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] text-[var(--qf-text-muted)]',
};

export function StatusBadge({ status, className }: { status: AnyStatus; className?: string }) {
  const style =
    STATUS_STYLES[status] ??
    'border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] text-[var(--qf-text-muted)]';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        style,
        className,
      )}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}
