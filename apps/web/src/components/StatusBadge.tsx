import type { CounterStatus, QueueStatus, TicketStatus } from '@queueflow/shared-types';
import { cn } from '../lib/utils';

type AnyStatus = TicketStatus | QueueStatus | CounterStatus | string;

const STATUS_STYLES: Record<string, string> = {
  WAITING:
    'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300',
  CALLED:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  SERVING:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  COMPLETED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  NO_SHOW:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  CANCELLED:
    'border-slate-200 bg-slate-100 text-slate-700 dark:border-[#263449] dark:bg-[#1A2639] dark:text-[#94A3B8]',
  ABORTED:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  OPEN: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  PAUSED:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  CLOSED:
    'border-slate-200 bg-slate-100 text-slate-700 dark:border-[#263449] dark:bg-[#1A2639] dark:text-[#94A3B8]',
  AVAILABLE:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  BUSY: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300',
  BREAK:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  OFFLINE:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-[#263449] dark:bg-[#1A2639] dark:text-[#94A3B8]',
};

export function StatusBadge({ status, className }: { status: AnyStatus; className?: string }) {
  const style =
    STATUS_STYLES[status] ??
    'border-slate-200 bg-slate-100 text-slate-700 dark:border-[#263449] dark:bg-[#1A2639] dark:text-[#94A3B8]';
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
