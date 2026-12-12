import {
  BRANCH_OPERATIONAL_STATUS,
  COUNTER_STATUS,
  QUEUE_STATUS,
  STAFF_AVAILABILITY_STATUS,
  type CounterDto,
  type QueueDto,
} from '@queueflow/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Layers,
  MonitorPlay,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { StatusBadge } from '../../components/StatusBadge';
import {
  AlertBanner,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  EmptyState,
  MetricCard,
  PageHeader,
} from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription';
import {
  getAnalyticsOverview,
  getAnalyticsPeakHours,
  listAuditLogs,
  listBranchCounters,
  listBranchQueues,
  listBranchServices,
  listBranchStaff,
} from '../../lib/api-client';
import { formatDurationSeconds, formatShortDate } from '../../lib/format';
import { readOnboardingState, setOnboardingDismissed } from '../../lib/onboarding';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function OrgOverviewPage() {
  const queryClient = useQueryClient();
  const {
    activeOrgId,
    activeIndustry,
    activeBranch,
    activeBranchId,
    canManageOrg,
    canAdministerOrg,
  } = useWorkspace();
  const [dismissedBanner, setDismissedBanner] = useState<boolean>(() => {
    if (!activeOrgId) return false;
    return readOnboardingState().dismissedForOrgIds.includes(activeOrgId);
  });

  const today = useMemo(() => todayIsoDate(), []);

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
  const countersQuery = useQuery({
    queryKey: ['branch-counters', activeBranchId],
    queryFn: () => listBranchCounters(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const staffQuery = useQuery({
    queryKey: ['branch-staff', activeBranchId],
    queryFn: () => listBranchStaff(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const analyticsQuery = useQuery({
    queryKey: ['overview-analytics', activeOrgId, activeBranchId, today],
    queryFn: () =>
      getAnalyticsOverview({
        organizationId: activeOrgId!,
        branchId: activeBranchId!,
        from: today,
        to: today,
      }),
    enabled: Boolean(activeOrgId && activeBranchId && canManageOrg),
  });
  const peakHoursQuery = useQuery({
    queryKey: ['overview-peak-hours', activeOrgId, activeBranchId, today],
    queryFn: () =>
      getAnalyticsPeakHours({
        organizationId: activeOrgId!,
        branchId: activeBranchId!,
        from: today,
        to: today,
      }),
    enabled: Boolean(activeOrgId && activeBranchId && canManageOrg),
  });
  const auditQuery = useQuery({
    queryKey: ['overview-audit', activeOrgId],
    queryFn: () => listAuditLogs(activeOrgId!),
    enabled: Boolean(activeOrgId && canAdministerOrg),
  });

  const rooms = useMemo(
    () => (activeBranchId ? [`branch:${activeBranchId}`] : []),
    [activeBranchId],
  );

  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms,
    enabled: rooms.length > 0,
    onEvent: () => {
      void queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] });
      void queryClient.invalidateQueries({ queryKey: ['branch-counters', activeBranchId] });
    },
    onSnapshotRecovery: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] }),
        queryClient.invalidateQueries({ queryKey: ['branch-counters', activeBranchId] }),
      ]);
    },
  });

  const services = useMemo(
    () => servicesQuery.data?.services ?? [],
    [servicesQuery.data?.services],
  );
  const queues = useMemo(() => queuesQuery.data?.queues ?? [], [queuesQuery.data?.queues]);
  const counters = useMemo(
    () => countersQuery.data?.counters ?? [],
    [countersQuery.data?.counters],
  );

  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

  const totalWaiting = useMemo(() => queues.reduce((sum, q) => sum + q.waitingCount, 0), [queues]);
  const openQueueCount = useMemo(
    () => queues.filter((q) => q.status === QUEUE_STATUS.OPEN).length,
    [queues],
  );
  const onlineCounters = useMemo(
    () =>
      counters.filter(
        (c) =>
          c.isActive && (c.status === COUNTER_STATUS.AVAILABLE || c.status === COUNTER_STATUS.BUSY),
      ),
    [counters],
  );
  const unavailableCounters = useMemo(
    () =>
      counters.filter(
        (c) =>
          c.isActive && (c.status === COUNTER_STATUS.BREAK || c.status === COUNTER_STATUS.OFFLINE),
      ),
    [counters],
  );

  const delayedQueues = useMemo(() => {
    return queues.filter((q) => {
      if (q.waitingCount === 0) return false;
      const eligibleOnline = onlineCounters.some((c) => c.serviceIds.includes(q.serviceId));
      return q.status === QUEUE_STATUS.PAUSED || !eligibleOnline || q.waitingCount >= 6;
    });
  }, [queues, onlineCounters]);

  const activeHours = useMemo(() => {
    const hours = peakHoursQuery.data?.hours ?? [];
    return hours.filter((h) => h.arrivals > 0 || (h.hour >= 8 && h.hour <= 19));
  }, [peakHoursQuery.data?.hours]);
  const hasAnyArrivalsToday = activeHours.some((h) => h.arrivals > 0);

  const setupIncomplete =
    Boolean(activeBranchId) &&
    !servicesQuery.isLoading &&
    !countersQuery.isLoading &&
    !queuesQuery.isLoading &&
    (services.length === 0 || counters.length === 0 || openQueueCount === 0);

  if (!activeBranch) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Operations"
          title="Operations Overview"
          description="Select or create a branch to inspect live queue flow and counter coverage."
        />
        <EmptyState
          icon={Sparkles}
          title="No branches configured yet"
          description="Add your first service location using the setup checklist so customers can join queues."
          action={
            <Link
              to="/org/onboarding"
              className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
            >
              Launch setup wizard
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${activeIndustry.displayName} · Operations`}
        title={`${activeBranch.name} Overview`}
        description={`Live ${activeIndustry.terminology.customerLabelPlural.toLowerCase()} demand, ${activeIndustry.terminology.resourceLabelPlural.toLowerCase()}, and same-day throughput.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={
                activeBranch.operationalStatus === BRANCH_OPERATIONAL_STATUS.OPEN
                  ? 'success'
                  : 'warning'
              }
            >
              {activeBranch.operationalStatus.replace(/_/g, ' ')}
            </Badge>
            <ConnectionBadge
              connectionState={connectionState}
              lastUpdatedAt={lastUpdatedAt}
              onRefresh={() => {
                void queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] });
                void queryClient.invalidateQueries({
                  queryKey: ['branch-counters', activeBranchId],
                });
                void queryClient.invalidateQueries({ queryKey: ['branch-staff', activeBranchId] });
                void queryClient.invalidateQueries({ queryKey: ['overview-analytics'] });
              }}
            />
            <Link
              to="/operator"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--qf-accent)] px-3.5 text-xs font-semibold text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              <span>Counter desk</span>
            </Link>
          </div>
        }
      />

      {setupIncomplete && !dismissedBanner && canManageOrg && (
        <AlertBanner
          tone="info"
          title="Finish setting up this location"
          message={`Missing ${
            services.length === 0
              ? 'services, counters, and an open queue'
              : counters.length === 0
                ? 'counters and an open queue'
                : 'an open queue'
          } before visitors can check in.`}
          action={
            <Link
              to="/org/onboarding"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--qf-accent)] px-3 text-xs font-semibold text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
            >
              <span>Resume setup</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
          onDismiss={() => {
            if (activeOrgId) setOnboardingDismissed(activeOrgId, true);
            setDismissedBanner(true);
          }}
        />
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Currently waiting"
          value={totalWaiting}
          sublabel={`${openQueueCount} open queue${openQueueCount === 1 ? '' : 's'} right now`}
          icon={Users}
          tone={totalWaiting > 0 ? 'accent' : 'neutral'}
        />
        <MetricCard
          label="Average wait today"
          value={
            canManageOrg
              ? analyticsQuery.isLoading
                ? '...'
                : analyticsQuery.data?.summary.avgWaitSeconds != null
                  ? formatDurationSeconds(analyticsQuery.data.summary.avgWaitSeconds)
                  : 'No completed calls'
              : 'Manager view'
          }
          sublabel={
            canManageOrg && analyticsQuery.data?.summary.p90WaitSeconds != null
              ? `P90 wait: ${formatDurationSeconds(analyticsQuery.data.summary.p90WaitSeconds)}`
              : 'Measured after tickets are called'
          }
          icon={Clock}
          tone="neutral"
        />
        <MetricCard
          label="Completed today"
          value={
            canManageOrg
              ? analyticsQuery.isLoading
                ? '...'
                : (analyticsQuery.data?.summary.completedCount ?? 0)
              : 'Manager view'
          }
          sublabel={
            canManageOrg && analyticsQuery.data?.summary.completionRate != null
              ? `${Math.round(analyticsQuery.data.summary.completionRate * 100)}% completion rate`
              : `${queues.reduce((s, q) => s + q.servingCount, 0)} currently serving`
          }
          icon={Activity}
          tone="success"
        />
        <MetricCard
          label="Active counters"
          value={`${onlineCounters.length} / ${counters.filter((c) => c.isActive).length}`}
          sublabel={
            counters.length === 0
              ? 'No counters configured'
              : `${unavailableCounters.length} on break or offline`
          }
          icon={Layers}
          tone={counters.length === 0 || onlineCounters.length === 0 ? 'warning' : 'success'}
        />
      </div>

      {/* Main Grid: Live Queues + Attention Signals */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--qf-text)]">Live queues</h2>
            <Link
              to="/org/queues"
              className="text-xs font-medium text-[var(--qf-accent)] hover:underline"
            >
              Manage queues
            </Link>
          </div>
          <DataTable<QueueDto>
            rows={queues}
            getRowKey={(q) => q.id}
            emptyState={
              <EmptyState
                icon={Layers}
                title="No queues in this branch yet"
                description="Create a queue under Services or open one via the guided setup wizard."
                action={
                  <Link
                    to="/org/queues"
                    className="inline-flex h-8 items-center rounded-lg border border-[var(--qf-border)] px-3 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                  >
                    Open Live Queues
                  </Link>
                }
              />
            }
            columns={[
              {
                key: 'service',
                header: 'Service',
                cell: (q) => {
                  const svc = serviceById.get(q.serviceId);
                  return (
                    <div>
                      <p className="font-medium text-[var(--qf-text)]">{svc?.name ?? q.name}</p>
                      <p className="text-xs text-[var(--qf-text-muted)]">{q.name}</p>
                    </div>
                  );
                },
              },
              {
                key: 'status',
                header: 'Status',
                cell: (q) => <StatusBadge status={q.status} />,
              },
              {
                key: 'waiting',
                header: 'Waiting',
                align: 'right',
                cell: (q) => <span className="font-semibold tabular-nums">{q.waitingCount}</span>,
              },
              {
                key: 'called',
                header: 'Called / Serving',
                align: 'right',
                cell: (q) => (
                  <span className="text-xs text-[var(--qf-text-muted)] tabular-nums">
                    {q.calledCount} / {q.servingCount}
                  </span>
                ),
              },
            ]}
          />

          {/* Arrival Trends */}
          {canManageOrg && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Today&apos;s arrival trend</CardTitle>
                  <CardDescription>Hourly customer check-ins recorded today</CardDescription>
                </div>
                <Link
                  to="/org/analytics"
                  className="text-xs font-medium text-[var(--qf-accent)] hover:underline"
                >
                  Full analytics
                </Link>
              </CardHeader>
              <CardContent>
                {!hasAnyArrivalsToday ? (
                  <EmptyState
                    title="No arrivals recorded today"
                    description="Check-ins will plot here automatically by hour once customers join a queue today."
                  />
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={activeHours}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--qf-border)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="hourLabel"
                          tick={{ fontSize: 11, fill: 'var(--qf-text-muted)' }}
                          axisLine={{ stroke: 'var(--qf-border)' }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: 'var(--qf-text-muted)' }}
                          axisLine={{ stroke: 'var(--qf-border)' }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--qf-surface)',
                            borderColor: 'var(--qf-border)',
                            borderRadius: '0.5rem',
                            color: 'var(--qf-text)',
                            fontSize: '12px',
                          }}
                        />
                        <Bar
                          dataKey="arrivals"
                          name="Check-ins"
                          fill="var(--qf-accent)"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Attention Panels + Counter Activity + Recent Events */}
        <div className="space-y-6">
          {/* Delayed Queues */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Queue attention</CardTitle>
                <CardDescription>Paused, unstaffed, or high-wait queues</CardDescription>
              </div>
              {delayedQueues.length > 0 && <Badge tone="warning">{delayedQueues.length}</Badge>}
            </CardHeader>
            <CardContent>
              {delayedQueues.length === 0 ? (
                <p className="text-xs text-[var(--qf-text-muted)]">
                  {queues.length === 0
                    ? 'No queues created yet.'
                    : 'No stalled or unstaffed waiting queues detected.'}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {delayedQueues.map((q) => {
                    const hasCounter = onlineCounters.some((c) =>
                      c.serviceIds.includes(q.serviceId),
                    );
                    const reason =
                      q.status === QUEUE_STATUS.PAUSED
                        ? 'Queue is paused with customers waiting'
                        : !hasCounter
                          ? 'No counter currently online for this service'
                          : `${q.waitingCount} customers waiting`;
                    return (
                      <li
                        key={q.id}
                        className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div>
                          <p className="font-semibold text-[var(--qf-text)]">{q.name}</p>
                          <p className="text-[var(--qf-text-muted)]">{reason}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Staff Availability */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{activeIndustry.terminology.staffLabelPlural} on roster</CardTitle>
                <CardDescription>Live availability &amp; assigned stations</CardDescription>
              </div>
              <Link
                to="/org/staff"
                className="text-xs font-medium text-[var(--qf-accent)] hover:underline"
              >
                Manage
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {(staffQuery.data?.staff ?? []).length === 0 ? (
                <p className="text-xs text-[var(--qf-text-muted)]">
                  No {activeIndustry.terminology.staffLabelPlural.toLowerCase()} configured yet.
                </p>
              ) : (
                (staffQuery.data?.staff ?? []).slice(0, 6).map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--qf-border)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--qf-text)]">{st.displayName}</p>
                      <p className="truncate text-[11px] text-[var(--qf-text-muted)]">
                        {st.assignedCounterName ?? 'Unassigned station'}
                      </p>
                    </div>
                    <Badge
                      tone={
                        st.status === STAFF_AVAILABILITY_STATUS.AVAILABLE
                          ? 'success'
                          : st.status === STAFF_AVAILABILITY_STATUS.ON_BREAK
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {st.status.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Counter Activity & Unavailable Counters */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Counter activity</CardTitle>
                <CardDescription>Live desk status &amp; offline alerts</CardDescription>
              </div>
              <Link
                to="/org/counters"
                className="text-xs font-medium text-[var(--qf-accent)] hover:underline"
              >
                Manage
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {counters.length === 0 ? (
                <p className="text-xs text-[var(--qf-text-muted)]">
                  No counters configured for {activeBranch.name}.
                </p>
              ) : (
                counters.map((c: CounterDto) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--qf-border)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--qf-text)]">{c.name}</p>
                      <p className="truncate text-[11px] text-[var(--qf-text-muted)]">
                        {c.activeServiceId
                          ? (serviceById.get(c.activeServiceId)?.name ?? 'Assigned service')
                          : 'No active service selected'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {c.breakRequested && <Badge tone="warning">Break queued</Badge>}
                      <StatusBadge status={c.status} />
                    </div>
                  </div>
                ))
              )}
              {unavailableCounters.length > 0 && (
                <p className="flex items-center gap-1.5 pt-1 text-[11px] text-[var(--qf-text-muted)]">
                  <XCircle className="h-3.5 w-3.5 text-amber-500" />
                  <span>
                    {unavailableCounters.length} counter(s) currently unavailable (break or
                    offline).
                  </span>
                </p>
              )}
            </CardContent>
          </Card>

          {/* Recent Operational Events */}
          {canAdministerOrg && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Recent operational events</CardTitle>
                  <CardDescription>Latest organization activity</CardDescription>
                </div>
                <Link
                  to="/org/audit"
                  className="text-xs font-medium text-[var(--qf-accent)] hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent>
                {(auditQuery.data?.items ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--qf-text-muted)]">
                    No audit events recorded yet.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {(auditQuery.data?.items ?? []).slice(0, 6).map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-start justify-between gap-2 border-b border-[var(--qf-border)] pb-2 text-xs last:border-b-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--qf-text)]">
                            {ev.action.replace(/\./g, ' ')}
                          </p>
                          <p className="text-[11px] text-[var(--qf-text-muted)]">
                            {ev.resourceType}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-[var(--qf-text-muted)] tabular-nums">
                          {formatShortDate(ev.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
