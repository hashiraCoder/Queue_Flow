import { TICKET_STATUS } from '@queueflow/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Clock, Monitor, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Button, EmptyState } from '../components/ui';
import { useRealtimeSubscription } from '../hooks/useRealtimeSubscription';
import { getPublicDisplayBoard } from '../lib/api-client';
import { playNotificationChime } from '../lib/audio';

function formatBranchClock(now: Date, timezone?: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timezone || undefined,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(now);
  } catch {
    return now.toLocaleTimeString();
  }
}

export function PublicDisplayBoardPage() {
  const { slug = '' } = useParams();
  const queryClient = useQueryClient();
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const seenCalledSignatureRef = useRef<string>('');

  const displayQuery = useQuery({
    queryKey: ['public', 'display', slug],
    queryFn: () => getPublicDisplayBoard(slug),
    enabled: Boolean(slug),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSnapshotRecovery = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['public', 'display', slug] });
  }, [queryClient, slug]);

  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms: slug ? [`display:${slug}`] : [],
    enabled: Boolean(slug),
    onEvent: () => void handleSnapshotRecovery(),
    onSnapshotRecovery: handleSnapshotRecovery,
  });

  const calledTokensSignature = useMemo(() => {
    const tokens = displayQuery.data?.activeTokens ?? [];
    return tokens
      .filter((t) => t.status === TICKET_STATUS.CALLED)
      .map((t) => `${t.ticketId}:${t.calledAt ?? ''}`)
      .sort()
      .join('|');
  }, [displayQuery.data?.activeTokens]);

  useEffect(() => {
    if (!soundEnabled) {
      seenCalledSignatureRef.current = calledTokensSignature;
      return;
    }
    if (calledTokensSignature && calledTokensSignature !== seenCalledSignatureRef.current) {
      seenCalledSignatureRef.current = calledTokensSignature;
      playNotificationChime();
    } else if (!calledTokensSignature) {
      seenCalledSignatureRef.current = '';
    }
  }, [calledTokensSignature, soundEnabled]);

  if (displayQuery.isLoading) {
    return (
      <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-10 text-center text-sm text-[var(--qf-text-muted)]">
        Loading waiting area display...
      </div>
    );
  }

  if (displayQuery.isError || !displayQuery.data) {
    return (
      <EmptyState
        icon={Monitor}
        title="Display board unavailable"
        description="Check the branch link or return to the service directory."
        action={
          <Link
            to="/directory"
            className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
          >
            Service directory
          </Link>
        }
      />
    );
  }

  const { branch, activeTokens, waitingCountsByService } = displayQuery.data;
  const calledTokens = activeTokens.filter((entry) => entry.status === TICKET_STATUS.CALLED);
  const latestCalled = calledTokens[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--qf-accent)] text-[var(--qf-accent-fg)]">
            <Monitor className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {branch.name} — Now Serving
            </h1>
            <p className="text-xs text-[var(--qf-text-muted)]">
              Please watch for your ticket number and assigned counter
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--qf-text)] tabular-nums">
            <Clock className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
            <span>{formatBranchClock(now, branch.timezone)}</span>
          </span>
          <Button
            variant={soundEnabled ? 'primary' : 'outline'}
            size="sm"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playNotificationChime();
            }}
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>{soundEnabled ? 'Chime on' : 'Enable chime'}</span>
          </Button>
          <ConnectionBadge
            connectionState={connectionState}
            lastUpdatedAt={lastUpdatedAt}
            onRefresh={() => void handleSnapshotRecovery()}
          />
        </div>
      </div>

      {latestCalled && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-amber-400 bg-amber-50/90 px-6 py-4 text-amber-950 dark:border-amber-500/70 dark:bg-amber-500/15 dark:text-amber-100">
          <div className="flex items-center gap-3">
            <BellRing className="h-6 w-6 shrink-0 animate-pulse text-amber-600 dark:text-amber-300" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider">Now calling</p>
              <p className="text-lg font-bold">
                Ticket <span className="font-mono">{latestCalled.displayToken}</span> please proceed
                to {latestCalled.counterName ?? 'assigned counter'}
              </p>
            </div>
          </div>
          <span className="text-xs font-medium opacity-80">{latestCalled.serviceName}</span>
        </div>
      )}

      {activeTokens.length === 0 ? (
        <EmptyState
          icon={Monitor}
          title="No tickets currently called"
          description="Called and active tickets will appear here automatically."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {activeTokens.map((entry) => {
            const isCalled = entry.status === TICKET_STATUS.CALLED;
            return (
              <div
                key={entry.ticketId}
                className={`rounded-xl border-2 bg-[var(--qf-surface)] p-6 ${
                  isCalled
                    ? 'border-amber-400 dark:border-amber-500/70'
                    : 'border-[var(--qf-border)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--qf-text-muted)]">
                    {entry.serviceName}
                  </span>
                  <StatusBadge status={entry.status} />
                </div>
                <p className="mt-3 font-mono text-5xl font-bold tracking-tight text-[var(--qf-accent)] tabular-nums">
                  {entry.displayToken}
                </p>
                <p className="mt-2 text-lg font-semibold text-[var(--qf-text)]">
                  → {entry.counterName ?? 'Counter'}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {waitingCountsByService.length > 0 && (
        <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-5">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--qf-text-muted)]">
            Waiting by service
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {waitingCountsByService.map((svc) => (
              <div
                key={svc.serviceId}
                className="flex items-center justify-between rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] px-3.5 py-2.5"
              >
                <span className="text-sm font-medium">{svc.serviceName}</span>
                <span className="font-mono text-base font-bold text-[var(--qf-accent)] tabular-nums">
                  {svc.waitingCount}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
