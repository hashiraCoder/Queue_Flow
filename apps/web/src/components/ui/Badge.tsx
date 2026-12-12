import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type BadgeTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'critical';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] text-[var(--qf-text-muted)]',
  accent: 'border-[var(--qf-accent)]/25 bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]',
  info: 'border-[var(--qf-accent)]/25 bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]',
  success:
    'border-emerald-700/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  warning:
    'border-[#B95C3D]/30 bg-[#B95C3D]/12 text-[#8F3F24] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#E9A086]',
  critical:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
