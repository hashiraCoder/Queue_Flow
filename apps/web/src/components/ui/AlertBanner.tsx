import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type AlertTone = 'info' | 'success' | 'warning' | 'critical';

const ALERT_STYLES: Record<AlertTone, string> = {
  info: 'border-[var(--qf-accent)]/25 bg-[var(--qf-accent-soft)] text-[var(--qf-text)]',
  success:
    'border-emerald-700/20 bg-emerald-50/80 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  warning:
    'border-[#B95C3D]/30 bg-[#B95C3D]/10 text-[#6F2E19] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#F5C5B4]',
  critical:
    'border-red-200 bg-red-50/80 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200',
};

const ALERT_ICON = {
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  critical: AlertCircle,
};

export function AlertBanner({
  tone = 'info',
  title,
  message,
  action,
  onDismiss,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  message: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const Icon = ALERT_ICON[tone];
  return (
    <div
      role={tone === 'critical' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
        ALERT_STYLES[tone],
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-0.5">
          {title && <p className="font-semibold leading-5">{title}</p>}
          <div className="text-xs leading-relaxed opacity-90 sm:text-sm">{message}</div>
        </div>
      </div>
      {(action || onDismiss) && (
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 opacity-75 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
