import {
  COUNTER_STATUS,
  QUEUE_STATUS,
  TICKET_STATUS,
  type CounterStatus,
} from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  Clock,
  Coffee,
  History,
  Layers,
  Megaphone,
  MonitorPlay,
  Play,
  Power,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { DynamicIntakeInputs } from '../components/DynamicIntakeInputs';
import { StatusBadge } from '../components/StatusBadge';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
} from '../components/ui';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useRealtimeSubscription } from '../hooks/useRealtimeSubscription';
import {
  ApiClientError,
  abortTicket,
  callNextTicket,
  checkInTicket,
  completeTicket,
  getCounterWorkspace,
  joinQueue,
  listBranchCounters,
  listBranchQueues,
  listBranchServices,
  listBranchStaff,
  markTicketNoShow,
  recallTicket,
  transferTicket,
  updateCounterStatus,
} from '../lib/api-client';
import { formatDurationSeconds, formatShortDate } from '../lib/format';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `op-call-${crypto.randomUUID()}`;
  }
  return `op-call-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function OperatorWorkspacePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    organizations,
    activeOrgId,
    activeIndustry,
    branches,
    activeBranchId,
    canManageOrg,
    setActiveOrgId,
    setActiveBranchId,
  } = useWorkspace();

  const [selectedCounterId, setSelectedCounterId] = useState(searchParams.get('counter') ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [abortDialogOpen, setAbortDialogOpen] = useState(false);
  const [abortReason, setAbortReason] = useState('');
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferQueueId, setTransferQueueId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [walkInDialogOpen, setWalkInDialogOpen] = useState(false);
  const [walkInQueueId, setWalkInQueueId] = useState('');
  const [walkInGuestName, setWalkInGuestName] = useState('');
  const [walkInStaffId, setWalkInStaffId] = useState('');
  const [walkInIntake, setWalkInIntake] = useState<Record<string, string | boolean>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const callNextKeyRef = useRef<string>(createIdempotencyKey());

  // Sync URL ?org=&branch= on first load if provided
  useEffect(() => {
    const paramOrg = searchParams.get('org');
    const paramBranch = searchParams.get('branch');
    if (paramOrg && paramOrg !== activeOrgId && organizations.some((o) => o.id === paramOrg)) {
      setActiveOrgId(paramOrg);
    }
    if (
      paramBranch &&
      paramBranch !== activeBranchId &&
      branches.some((b) => b.id === paramBranch)
    ) {
      setActiveBranchId(paramBranch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countersQuery = useQuery({
    queryKey: ['branch-counters', activeBranchId],
    queryFn: () => listBranchCounters(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const servicesQuery = useQuery({
    queryKey: ['branch-services', activeBranchId],
    queryFn: () => listBranchServices(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const queuesQuery = useQuery({
    queryKey: ['branch-queues', activeBranchId],
    queryFn: () => listBranchQueues(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const staffQuery = useQuery({
    queryKey: ['branch-staff', activeBranchId],
    queryFn: () => listBranchStaff(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });

  const counters = useMemo(
    () => countersQuery.data?.counters ?? [],
    [countersQuery.data?.counters],
  );
  const services = useMemo(
    () => servicesQuery.data?.services ?? [],
    [servicesQuery.data?.services],
  );

  const activeCounterId = useMemo(() => {
    if (counters.length === 0) return '';
    if (selectedCounterId && counters.some((c) => c.id === selectedCounterId)) {
      return selectedCounterId;
    }
    return counters[0]!.id;
  }, [counters, selectedCounterId]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (activeOrgId) next.set('org', activeOrgId);
    if (activeBranchId) next.set('branch', activeBranchId);
    if (activeCounterId) next.set('counter', activeCounterId);
    setSearchParams(next, { replace: true });
  }, [activeOrgId, activeBranchId, activeCounterId, setSearchParams]);

  const workspaceQuery = useQuery({
    queryKey: ['counter-workspace', activeCounterId],
    queryFn: () => getCounterWorkspace(activeCounterId),
    enabled: Boolean(activeCounterId),
    refetchInterval: (query) => (query.state.error ? 5000 : false),
  });

  const rooms = useMemo(() => {
    const list: string[] = [];
    if (activeBranchId) list.push(`branch:${activeBranchId}`);
    if (activeCounterId) list.push(`counter:${activeCounterId}`);
    return list;
  }, [activeBranchId, activeCounterId]);

  const refreshWorkspace = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['counter-workspace', activeCounterId] }),
      queryClient.invalidateQueries({ queryKey: ['branch-counters', activeBranchId] }),
      queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] }),
    ]);
  }, [queryClient, activeCounterId, activeBranchId]);

  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms,
    enabled: rooms.length > 0,
    onEvent: () => void refreshWorkspace(),
    onSnapshotRecovery: refreshWorkspace,
  });

  const handleApiError = (err: unknown) => {
    setInfoMsg(null);
    setErrorMsg(
      err instanceof ApiClientError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Action failed',
    );
  };

  const counterStatusMutation = useMutation({
    mutationFn: (payload: {
      status: CounterStatus;
      activeServiceId?: string | null;
      breakRequested?: boolean;
    }) => updateCounterStatus(activeCounterId, payload),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setInfoMsg(
        res.counter.breakRequested && res.counter.status === COUNTER_STATUS.BUSY
          ? 'Break requested. Counter will switch to break as soon as this ticket finishes.'
          : `Counter status updated to ${res.counter.status.toLowerCase()}.`,
      );
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const callNextMutation = useMutation({
    mutationFn: () => callNextTicket(activeCounterId, callNextKeyRef.current),
    onSuccess: async (res) => {
      setErrorMsg(null);
      callNextKeyRef.current = createIdempotencyKey();
      setInfoMsg(
        res.queueEmpty || !res.ticket
          ? 'No customers waiting in the eligible open queues right now.'
          : `Called ticket ${res.ticket.displayToken}.`,
      );
      await refreshWorkspace();
    },
    onError: (err) => {
      callNextKeyRef.current = createIdempotencyKey();
      handleApiError(err);
    },
  });

  const checkInMutation = useMutation({
    mutationFn: ({ ticketId, version }: { ticketId: string; version: number }) =>
      checkInTicket(ticketId, version),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setInfoMsg(`Service started for ${res.ticket.displayToken}.`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const completeMutation = useMutation({
    mutationFn: ({ ticketId, version }: { ticketId: string; version: number }) =>
      completeTicket(ticketId, version),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setInfoMsg(`Completed ${res.ticket.displayToken}.`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const noShowMutation = useMutation({
    mutationFn: ({ ticketId, version }: { ticketId: string; version: number }) =>
      markTicketNoShow(ticketId, version),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setInfoMsg(`Marked ${res.ticket.displayToken} as missed turn.`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const abortMutation = useMutation({
    mutationFn: ({
      ticketId,
      reason,
      version,
    }: {
      ticketId: string;
      reason: string;
      version: number;
    }) => abortTicket(ticketId, reason, version),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setAbortDialogOpen(false);
      setAbortReason('');
      setInfoMsg(`Aborted ticket ${res.ticket.displayToken}.`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const recallMutation = useMutation({
    mutationFn: ({ ticketId, version }: { ticketId: string; version: number }) =>
      recallTicket(ticketId, version),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setInfoMsg(`Recalled ${res.ticket.displayToken} (call #${res.ticket.recallCount + 1}).`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const transferMutation = useMutation({
    mutationFn: ({
      ticketId,
      targetQueueId,
      reason,
      expectedVersion,
    }: {
      ticketId: string;
      targetQueueId: string;
      reason?: string;
      expectedVersion: number;
    }) => transferTicket(ticketId, { targetQueueId, reason, expectedVersion }),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setTransferDialogOpen(false);
      setTransferReason('');
      setInfoMsg(`Transferred ticket to ${res.ticket.displayToken}.`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const walkInMutation = useMutation({
    mutationFn: () =>
      joinQueue(effectiveWalkInQueueId, createIdempotencyKey(), {
        customerDisplayName: walkInGuestName.trim() || undefined,
        preferredStaffId: walkInStaffId || undefined,
        intakeData: Object.keys(walkInIntake).length > 0 ? walkInIntake : undefined,
      }),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setWalkInDialogOpen(false);
      setWalkInGuestName('');
      setWalkInStaffId('');
      setWalkInIntake({});
      setInfoMsg(`Added walk-in ticket ${res.ticket.displayToken}.`);
      await refreshWorkspace();
    },
    onError: handleApiError,
  });

  const openBranchQueues = useMemo(
    () => (queuesQuery.data?.queues ?? []).filter((q) => q.status === QUEUE_STATUS.OPEN),
    [queuesQuery.data?.queues],
  );
  const staffList = staffQuery.data?.staff ?? [];
  const effectiveWalkInQueueId =
    openBranchQueues.find((q) => q.id === walkInQueueId)?.id ?? openBranchQueues[0]?.id ?? '';
  const walkInQueueObj = openBranchQueues.find((q) => q.id === effectiveWalkInQueueId);
  const walkInService = walkInQueueObj
    ? services.find((s) => s.id === walkInQueueObj.serviceId)
    : undefined;

  const anyPending =
    counterStatusMutation.isPending ||
    callNextMutation.isPending ||
    checkInMutation.isPending ||
    completeMutation.isPending ||
    noShowMutation.isPending ||
    abortMutation.isPending ||
    recallMutation.isPending ||
    transferMutation.isPending ||
    walkInMutation.isPending;

  const workspace = workspaceQuery.data;
  const counter = workspace?.counter;
  const activeTicket = workspace?.activeTicket ?? null;
  const activeQueue = workspace?.activeQueue ?? null;
  const waitingPreview = workspace?.waitingPreview ?? [];
  const recentEvents = workspace?.recentEvents ?? [];

  const supportedServices = counter
    ? services.filter((s) => counter.serviceIds.includes(s.id))
    : services;
  const activeService = services.find((s) => s.id === counter?.activeServiceId);

  const servingElapsedSeconds =
    activeTicket?.status === TICKET_STATUS.SERVING && activeTicket.servingStartedAt
      ? Math.max(0, Math.floor((nowMs - new Date(activeTicket.servingStartedAt).getTime()) / 1000))
      : null;

  const noShowRemainingSeconds =
    activeTicket?.status === TICKET_STATUS.CALLED && activeTicket.noShowDeadlineAt
      ? Math.max(0, Math.ceil((new Date(activeTicket.noShowDeadlineAt).getTime() - nowMs) / 1000))
      : null;

  const canCallNext =
    Boolean(counter) &&
    counter?.status === COUNTER_STATUS.AVAILABLE &&
    !activeTicket &&
    !anyPending;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (abortDialogOpen || transferDialogOpen || walkInDialogOpen || anyPending) return;
      const key = e.key.toLowerCase();
      if (key === 'n' && canCallNext) {
        e.preventDefault();
        callNextMutation.mutate();
      } else if (key === 's' && activeTicket?.status === TICKET_STATUS.CALLED) {
        e.preventDefault();
        checkInMutation.mutate({ ticketId: activeTicket.id, version: activeTicket.version });
      } else if (key === 'r' && activeTicket?.status === TICKET_STATUS.CALLED) {
        e.preventDefault();
        recallMutation.mutate({ ticketId: activeTicket.id, version: activeTicket.version });
      } else if (key === 'c' && activeTicket?.status === TICKET_STATUS.SERVING) {
        e.preventDefault();
        completeMutation.mutate({ ticketId: activeTicket.id, version: activeTicket.version });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    abortDialogOpen,
    transferDialogOpen,
    walkInDialogOpen,
    anyPending,
    canCallNext,
    activeTicket,
    callNextMutation,
    checkInMutation,
    recallMutation,
    completeMutation,
  ]);

  if (!countersQuery.isLoading && counters.length === 0) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <EmptyState
          icon={MonitorPlay}
          title="No counters configured at this branch"
          description={
            canManageOrg
              ? 'Create at least one counter and assign services before calling tickets from the desk.'
              : 'Ask your branch manager or organization owner to configure a counter for this location.'
          }
          action={
            canManageOrg ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Link
                  to="/org/counters"
                  className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
                >
                  Configure counters
                </Link>
                <Link
                  to="/org/onboarding"
                  className="inline-flex h-9 items-center rounded-lg border border-[var(--qf-border)] px-4 text-sm font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                >
                  Guided setup
                </Link>
              </div>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Counter & Connection Strip */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {organizations.length > 1 && (
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--qf-text-muted)]">
                Organization
              </label>
              <select
                value={activeOrgId ?? ''}
                onChange={(e) => {
                  setActiveOrgId(e.target.value);
                  setSelectedCounterId('');
                }}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm"
              >
                {organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {branches.length > 1 && (
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--qf-text-muted)]">
                Branch
              </label>
              <select
                value={activeBranchId ?? ''}
                onChange={(e) => {
                  setActiveBranchId(e.target.value);
                  setSelectedCounterId('');
                }}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="operator-counter-select"
              className="mb-1 block text-[11px] font-medium text-[var(--qf-text-muted)]"
            >
              Active counter
            </label>
            <select
              id="operator-counter-select"
              value={activeCounterId}
              onChange={(e) => setSelectedCounterId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm font-medium"
            >
              {counters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.status})
                </option>
              ))}
            </select>
          </div>

          {counter && (
            <div>
              <label
                htmlFor="operator-service-select"
                className="mb-1 block text-[11px] font-medium text-[var(--qf-text-muted)]"
              >
                Primary service
              </label>
              <select
                id="operator-service-select"
                value={counter.activeServiceId ?? ''}
                disabled={anyPending || Boolean(activeTicket)}
                onChange={(e) =>
                  counterStatusMutation.mutate({
                    status:
                      counter.status === COUNTER_STATUS.OFFLINE
                        ? COUNTER_STATUS.AVAILABLE
                        : counter.status,
                    activeServiceId: e.target.value || null,
                  })
                }
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm disabled:opacity-60"
              >
                {supportedServices.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.code} · {svc.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--qf-border)] pt-3 lg:border-t-0 lg:pt-0">
          {workspace?.assignedStaff && (
            <Badge tone="accent">{workspace.assignedStaff.displayName}</Badge>
          )}
          {counter && <StatusBadge status={counter.status} />}
          {openBranchQueues.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setWalkInDialogOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add walk-in</span>
            </Button>
          )}
          <ConnectionBadge
            connectionState={connectionState}
            lastUpdatedAt={lastUpdatedAt}
            onRefresh={() => void refreshWorkspace()}
          />
        </div>
      </div>

      {errorMsg && (
        <AlertBanner tone="critical" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {infoMsg && <AlertBanner tone="info" message={infoMsg} onDismiss={() => setInfoMsg(null)} />}

      {/* Main Two-Column Desk Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Active Ticket & Actions (2 cols) */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>
                  {counter?.name ?? 'Counter'} — {activeService?.name ?? 'All assigned services'}
                </CardTitle>
                <CardDescription>
                  {anyPending
                    ? 'Processing operation...'
                    : activeTicket
                      ? 'Active ticket synchronized with the queue.'
                      : counter?.status === COUNTER_STATUS.AVAILABLE
                        ? 'Ready to call the next waiting visitor.'
                        : 'Set counter available to begin calling tickets.'}
                </CardDescription>
              </div>
              {counter?.breakRequested && <Badge tone="warning">Break queued after ticket</Badge>}
            </CardHeader>

            <CardContent className="space-y-6">
              {activeTicket ? (
                <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-[var(--qf-text-muted)]">
                        Current ticket
                      </p>
                      <p className="mt-1 font-mono text-6xl font-bold tracking-tight text-[var(--qf-accent)] tabular-nums">
                        {activeTicket.displayToken}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <StatusBadge status={activeTicket.status} />
                      {servingElapsedSeconds !== null && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-1 text-xs font-semibold tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Elapsed: {formatDurationSeconds(servingElapsedSeconds)}</span>
                        </div>
                      )}
                      {noShowRemainingSeconds !== null && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 tabular-nums dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                          <BellRing className="h-3.5 w-3.5" />
                          <span>
                            Arrival window: {formatDurationSeconds(noShowRemainingSeconds)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* State-Machine Valid Ticket Controls */}
                  {(activeTicket.customerDisplayName ||
                    activeTicket.preferredStaffName ||
                    activeTicket.recallCount > 0 ||
                    (activeTicket.intakeData &&
                      Object.keys(activeTicket.intakeData).length > 0)) && (
                    <div className="mt-4 space-y-2 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {activeTicket.customerDisplayName && (
                          <span className="font-semibold text-[var(--qf-text)]">
                            {activeIndustry.terminology.customerLabel}:{' '}
                            {activeTicket.customerDisplayName}
                          </span>
                        )}
                        <Badge tone="neutral">{activeTicket.visitType.replace(/_/g, ' ')}</Badge>
                        {activeTicket.preferredStaffName && (
                          <Badge tone="accent">Requested: {activeTicket.preferredStaffName}</Badge>
                        )}
                        {activeTicket.recallCount > 0 && (
                          <Badge tone="warning">Recalled {activeTicket.recallCount}x</Badge>
                        )}
                      </div>
                      {activeTicket.intakeData &&
                        Object.keys(activeTicket.intakeData).length > 0 && (
                          <dl className="grid gap-1.5 border-t border-[var(--qf-border)] pt-2 sm:grid-cols-2">
                            {Object.entries(activeTicket.intakeData).map(([k, v]) => (
                              <div key={k}>
                                <dt className="text-[11px] text-[var(--qf-text-muted)]">{k}</dt>
                                <dd className="font-medium text-[var(--qf-text)]">
                                  {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap gap-3">
                    {activeTicket.status === TICKET_STATUS.CALLED && (
                      <>
                        <Button
                          size="lg"
                          variant="success"
                          disabled={anyPending}
                          loading={checkInMutation.isPending}
                          onClick={() =>
                            checkInMutation.mutate({
                              ticketId: activeTicket.id,
                              version: activeTicket.version,
                            })
                          }
                        >
                          <UserCheck className="h-4 w-4" />
                          <span>Check in &amp; start service</span>
                        </Button>
                        <Button
                          size="lg"
                          variant="outline"
                          disabled={anyPending}
                          loading={recallMutation.isPending}
                          onClick={() =>
                            recallMutation.mutate({
                              ticketId: activeTicket.id,
                              version: activeTicket.version,
                            })
                          }
                        >
                          <Megaphone className="h-4 w-4" />
                          <span>Recall</span>
                        </Button>
                        <Button
                          size="lg"
                          variant="outline"
                          disabled={anyPending}
                          loading={noShowMutation.isPending}
                          onClick={() =>
                            noShowMutation.mutate({
                              ticketId: activeTicket.id,
                              version: activeTicket.version,
                            })
                          }
                        >
                          <UserX className="h-4 w-4" />
                          <span>Mark missed turn</span>
                        </Button>
                      </>
                    )}

                    {activeTicket.status === TICKET_STATUS.SERVING && (
                      <Button
                        size="lg"
                        variant="success"
                        disabled={anyPending}
                        loading={completeMutation.isPending}
                        onClick={() =>
                          completeMutation.mutate({
                            ticketId: activeTicket.id,
                            version: activeTicket.version,
                          })
                        }
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Complete service</span>
                      </Button>
                    )}

                    {openBranchQueues.some((q) => q.id !== activeTicket.queueId) && (
                      <Button
                        size="lg"
                        variant="outline"
                        disabled={anyPending}
                        onClick={() => {
                          const target = openBranchQueues.find(
                            (q) => q.id !== activeTicket.queueId,
                          );
                          if (target) setTransferQueueId(target.id);
                          setTransferDialogOpen(true);
                        }}
                      >
                        <ArrowRightLeft className="h-4 w-4" />
                        <span>Transfer</span>
                      </Button>
                    )}

                    <Button
                      size="lg"
                      variant="danger"
                      disabled={anyPending}
                      onClick={() => setAbortDialogOpen(true)}
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Abort ticket</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--qf-border)] bg-[var(--qf-surface-subtle)]/50 px-6 py-10 text-center">
                  <Volume2 className="h-8 w-8 text-[var(--qf-accent)]" />
                  <h2 className="mt-3 text-base font-semibold">No ticket currently at desk</h2>
                  <p className="mt-1 max-w-md text-xs text-[var(--qf-text-muted)]">
                    {counter?.status === COUNTER_STATUS.AVAILABLE
                      ? 'Call the next waiting visitor in order when you are ready.'
                      : 'Switch counter status to Available to call the next ticket.'}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    <Button
                      size="lg"
                      disabled={!canCallNext}
                      loading={callNextMutation.isPending}
                      onClick={() => callNextMutation.mutate()}
                    >
                      <Play className="h-4 w-4" />
                      <span>Call next customer</span>
                    </Button>
                    {counter && counter.status !== COUNTER_STATUS.AVAILABLE && (
                      <Button
                        size="lg"
                        variant="success"
                        disabled={anyPending}
                        loading={counterStatusMutation.isPending}
                        onClick={() =>
                          counterStatusMutation.mutate({
                            status: COUNTER_STATUS.AVAILABLE,
                            breakRequested: false,
                          })
                        }
                      >
                        Go Available
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Desk Availability & Break Management */}
              {counter && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--qf-border)] pt-4">
                  <div className="text-xs text-[var(--qf-text-muted)]">Desk status controls</div>
                  <div className="flex flex-wrap gap-2">
                    {counter.status !== COUNTER_STATUS.AVAILABLE && !activeTicket && (
                      <Button
                        size="sm"
                        variant="success"
                        disabled={anyPending}
                        onClick={() =>
                          counterStatusMutation.mutate({
                            status: COUNTER_STATUS.AVAILABLE,
                            breakRequested: false,
                          })
                        }
                      >
                        Go Available
                      </Button>
                    )}

                    {counter.status === COUNTER_STATUS.BUSY ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={anyPending || counter.breakRequested}
                        onClick={() =>
                          counterStatusMutation.mutate({
                            status: COUNTER_STATUS.BUSY,
                            breakRequested: true,
                          })
                        }
                      >
                        <Coffee className="h-3.5 w-3.5" />
                        <span>
                          {counter.breakRequested ? 'Break queued' : 'Queue break after ticket'}
                        </span>
                      </Button>
                    ) : counter.status !== COUNTER_STATUS.BREAK ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={anyPending}
                        onClick={() =>
                          counterStatusMutation.mutate({
                            status: COUNTER_STATUS.BREAK,
                            breakRequested: false,
                          })
                        }
                      >
                        <Coffee className="h-3.5 w-3.5" />
                        <span>Take break</span>
                      </Button>
                    ) : null}

                    {counter.status !== COUNTER_STATUS.OFFLINE && !activeTicket && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={anyPending}
                        onClick={() =>
                          counterStatusMutation.mutate({
                            status: COUNTER_STATUS.OFFLINE,
                            breakRequested: false,
                          })
                        }
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>Sign off desk</span>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Context Panel: Queue Preview & Recent Activity */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[var(--qf-accent)]" />
                  <span>Current queue</span>
                </CardTitle>
                <CardDescription>
                  {activeQueue ? activeQueue.name : 'No active open queue'}
                </CardDescription>
              </div>
              {activeQueue && <StatusBadge status={activeQueue.status} />}
            </CardHeader>
            <CardContent className="space-y-4">
              {activeQueue ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-2.5">
                      <p className="text-[11px] text-[var(--qf-text-muted)]">Waiting</p>
                      <p className="text-lg font-bold tabular-nums">{activeQueue.waitingCount}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-2.5">
                      <p className="text-[11px] text-[var(--qf-text-muted)]">Called</p>
                      <p className="text-lg font-bold tabular-nums">{activeQueue.calledCount}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-2.5">
                      <p className="text-[11px] text-[var(--qf-text-muted)]">Serving</p>
                      <p className="text-lg font-bold tabular-nums">{activeQueue.servingCount}</p>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[var(--qf-text-muted)]">
                      <Users className="h-3.5 w-3.5" />
                      <span>Next in line</span>
                    </p>
                    {waitingPreview.length === 0 ? (
                      <p className="text-xs text-[var(--qf-text-muted)]">Queue is clear.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {waitingPreview.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between rounded-lg border border-[var(--qf-border)] px-3 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-[var(--qf-accent)]">
                                {item.displayToken}
                              </span>
                              {item.customerDisplayName && (
                                <span className="ml-2 text-[var(--qf-text)]">
                                  {item.customerDisplayName}
                                </span>
                              )}
                              {item.preferredStaffName && (
                                <span className="ml-1.5 text-[11px] text-[var(--qf-text-muted)]">
                                  · Req: {item.preferredStaffName}
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 text-[var(--qf-text-muted)] tabular-nums">
                              {formatShortDate(item.joinedAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[var(--qf-text-muted)]">
                  Open a queue under Live Queues to begin receiving visitors.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--qf-text-muted)]" />
                <span>Recent desk activity</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentEvents.length === 0 ? (
                <p className="text-xs text-[var(--qf-text-muted)]">No counter events yet today.</p>
              ) : (
                <ul className="space-y-2">
                  {recentEvents.slice(0, 6).map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-2 border-b border-[var(--qf-border)] pb-2 text-xs last:border-b-0 last:pb-0"
                    >
                      <span className="font-medium">
                        {ev.fromStatus ? `${ev.fromStatus} → ` : ''}
                        {ev.toStatus}
                      </span>
                      <span className="text-[11px] text-[var(--qf-text-muted)] tabular-nums">
                        {formatShortDate(ev.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={abortDialogOpen}
        title="Abort active ticket?"
        description="Provide a brief operational reason. This stops service for the current ticket immediately."
        confirmLabel="Abort ticket"
        loading={abortMutation.isPending}
        onConfirm={() =>
          activeTicket &&
          abortReason.trim() &&
          abortMutation.mutate({
            ticketId: activeTicket.id,
            reason: abortReason.trim(),
            version: activeTicket.version,
          })
        }
        onCancel={() => {
          setAbortDialogOpen(false);
          setAbortReason('');
        }}
      >
        <label className="mb-1 block text-xs font-medium">Reason</label>
        <input
          required
          value={abortReason}
          onChange={(e) => setAbortReason(e.target.value)}
          placeholder="e.g. Missing required documents"
          className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={transferDialogOpen}
        tone="primary"
        title="Transfer ticket to another queue"
        description={
          activeTicket
            ? `Move ${activeTicket.displayToken} to another open queue and release this ${activeIndustry.terminology.resourceLabel.toLowerCase()}.`
            : 'Select destination queue'
        }
        confirmLabel="Transfer ticket"
        loading={transferMutation.isPending}
        onConfirm={() =>
          activeTicket &&
          transferQueueId &&
          transferMutation.mutate({
            ticketId: activeTicket.id,
            targetQueueId: transferQueueId,
            reason: transferReason.trim() || undefined,
            expectedVersion: activeTicket.version,
          })
        }
        onCancel={() => {
          setTransferDialogOpen(false);
          setTransferReason('');
        }}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Destination queue</label>
            <select
              value={transferQueueId}
              onChange={(e) => setTransferQueueId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            >
              {openBranchQueues
                .filter((q) => q.id !== activeTicket?.queueId)
                .map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name} ({q.waitingCount} waiting)
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Transfer note (optional)</label>
            <input
              value={transferReason}
              onChange={(e) => setTransferReason(e.target.value)}
              placeholder="e.g. Requires fee clearance first"
              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
          </div>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={walkInDialogOpen}
        tone="primary"
        title={`Add walk-in ${activeIndustry.terminology.customerLabel.toLowerCase()}`}
        description="Issue a queue ticket on behalf of an in-person visitor."
        confirmLabel="Issue ticket"
        loading={walkInMutation.isPending}
        onConfirm={() => effectiveWalkInQueueId && walkInMutation.mutate()}
        onCancel={() => {
          setWalkInDialogOpen(false);
          setWalkInIntake({});
        }}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Open queue</label>
            <select
              value={effectiveWalkInQueueId}
              onChange={(e) => {
                setWalkInQueueId(e.target.value);
                setWalkInIntake({});
              }}
              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            >
              {openBranchQueues.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q.waitingCount} waiting)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Visitor name (optional)</label>
            <input
              value={walkInGuestName}
              onChange={(e) => setWalkInGuestName(e.target.value)}
              placeholder="Visitor full name"
              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
          </div>
          {staffList.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium">
                Preferred {activeIndustry.terminology.staffLabel.toLowerCase()} (optional)
              </label>
              <select
                value={walkInStaffId}
                onChange={(e) => setWalkInStaffId(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
              >
                <option value="">First available</option>
                {staffList
                  .filter(
                    (st) =>
                      st.isActive && (!walkInService || st.serviceIds.includes(walkInService.id)),
                  )
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.displayName}
                    </option>
                  ))}
              </select>
            </div>
          )}
          {walkInService?.intakeFields && walkInService.intakeFields.length > 0 && (
            <DynamicIntakeInputs
              idPrefix="desk-walkin"
              fields={walkInService.intakeFields}
              values={walkInIntake}
              onChange={(k, v) => setWalkInIntake((p) => ({ ...p, [k]: v }))}
            />
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}
