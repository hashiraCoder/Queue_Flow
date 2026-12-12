import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export function MetricCard({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'neutral',
  className,
}: {
  label: string;
  value: ReactNode;
  sublabel?: ReactNode;
  icon?: LucideIcon;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'critical';
  className?: string;
}) {
  const iconTone =
    tone === 'accent'
      ? 'bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
      : tone === 'success'
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
        : tone === 'warning'
          ? 'bg-[var(--qf-terracotta-soft)] text-[var(--qf-terracotta)]'
          : tone === 'critical'
            ? 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300'
            : 'bg-[var(--qf-surface-subtle)] text-[var(--qf-text-muted)]';

  return (
    <div
      className={cn(
        'rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-4',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-[var(--qf-text-muted)]">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--qf-text)] tabular-nums">
            {value}
          </p>
        </div>
        {Icon && (
          <div
            className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', iconTone)}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>
      {sublabel && <p className="mt-2 text-xs text-[var(--qf-text-muted)]">{sublabel}</p>}
    </div>
  );
}
