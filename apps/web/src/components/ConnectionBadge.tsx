import type { RealtimeConnectionState } from '@queueflow/shared-types';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';

export function ConnectionBadge({
  connectionState,
  lastUpdatedAt,
  onRefresh,
}: {
  connectionState: RealtimeConnectionState;
  lastUpdatedAt: Date | null;
  onRefresh?: () => void;
}) {
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const effectiveState = !browserOnline ? 'offline' : connectionState;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {effectiveState === 'connected' ? (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
          <Wifi className="h-3.5 w-3.5" />
          <span>Live updates</span>
        </span>
      ) : effectiveState === 'reconnecting' ? (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Syncing...</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Offline fallback</span>
        </span>
      )}

      {lastUpdatedAt && (
        <span className="text-[var(--qf-text-muted)] tabular-nums">
          Updated{' '}
          {lastUpdatedAt.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
      )}

      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh latest state"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 py-0.5 text-[var(--qf-text-muted)] transition-colors hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Refresh</span>
        </button>
      )}
    </div>
  );
}
