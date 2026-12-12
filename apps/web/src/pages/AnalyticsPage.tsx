import type { CapacityRecommendationStatus } from '@queueflow/shared-types';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Clock,
  Download,
  Gauge,
  HelpCircle,
  Star,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  DataTable,
  EmptyState,
  MetricCard,
  PageHeader,
  type BadgeTone,
} from '../components/ui';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  getAnalyticsCounterUtilization,
  getAnalyticsOverview,
  getAnalyticsPeakHours,
  getAnalyticsWaitingTimes,
  listBranchServices,
} from '../lib/api-client';
import { formatDurationSeconds } from '../lib/format';

function dateRangePreset(daysBack: number): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getTime() - daysBack * 24 * 3600_000);
  return {
    from: start.toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}

function formatPercent(ratio: number | null): string {
  if (ratio === null || Number.isNaN(ratio)) return '—';
  return `${(ratio * 100).toFixed(1)}%`;
}

function escapeCsvCell(value: string | number | null): string {
  if (value === null) return '';
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

const CAPACITY_META: Record<
  CapacityRecommendationStatus,
  { label: string; tone: BadgeTone; detail: string }
> = {
  SETUP_REQUIRED: {
    label: 'Setup required',
    tone: 'warning',
    detail: 'No eligible counters are assigned to this service yet.',
  },
  UNAVAILABLE: {
    label: 'Unavailable',
    tone: 'neutral',
    detail: 'Configured counters are currently offline and no recent arrivals occurred.',
  },
  INSUFFICIENT_DATA: {
    label: 'Insufficient data',
    tone: 'info',
    detail: 'Counters are ready, awaiting check-in activity in this date window.',
  },
  OVERLOADED: {
    label: 'Overloaded',
    tone: 'critical',
    detail: 'Arrival demand exceeds safe target counter utilization.',
  },
  OVER_PROVISIONED: {
    label: 'Under-utilized',
    tone: 'warning',
    detail: 'Multiple eligible counters have very low utilization.',
  },
  OPTIMAL: {
    label: 'Optimal',
    tone: 'success',
    detail: 'Staffing matches observed customer arrival load.',
  },
};

export function AnalyticsPage() {
  const { activeOrgId, branches, activeBranchId, canManageOrg } = useWorkspace();
  const initial = useMemo(() => dateRangePreset(6), []);

  const [branchFilter, setBranchFilter] = useState<string>('');
  const [serviceFilter, setServiceFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState(initial.from);
  const [toDate, setToDate] = useState(initial.to);
  const [slaWaitSeconds, setSlaWaitSeconds] = useState(900);
  const [showMetricHelp, setShowMetricHelp] = useState(false);

  const effectiveBranchId =
    branchFilter === 'ALL' ? undefined : branchFilter || activeBranchId || undefined;

  const servicesQuery = useQuery({
    queryKey: ['branch-services', effectiveBranchId],
    queryFn: () => listBranchServices(effectiveBranchId!),
    enabled: Boolean(effectiveBranchId),
  });

  const filterParams = {
    organizationId: activeOrgId ?? '',
    branchId: effectiveBranchId,
    serviceId: serviceFilter || undefined,
    from: fromDate,
    to: toDate,
    slaWaitSeconds,
  };

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', filterParams],
    queryFn: () => getAnalyticsOverview(filterParams),
    enabled: Boolean(activeOrgId && canManageOrg),
  });

  const waitingQuery = useQuery({
    queryKey: ['analytics-waiting', filterParams],
    queryFn: () => getAnalyticsWaitingTimes(filterParams),
    enabled: Boolean(activeOrgId && canManageOrg),
  });

  const peakHoursQuery = useQuery({
    queryKey: ['analytics-peak-hours', filterParams],
    queryFn: () => getAnalyticsPeakHours(filterParams),
    enabled: Boolean(activeOrgId && canManageOrg),
  });

  const utilizationQuery = useQuery({
    queryKey: ['analytics-utilization', activeOrgId, effectiveBranchId, fromDate, toDate],
    queryFn: () =>
      getAnalyticsCounterUtilization({
        organizationId: activeOrgId!,
        branchId: effectiveBranchId,
        from: fromDate,
        to: toDate,
      }),
    enabled: Boolean(activeOrgId && canManageOrg),
  });

  if (!canManageOrg) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Manager insights restricted"
        description="Organization owners and branch managers can inspect wait times, utilization, and staffing insights."
      />
    );
  }

  const overview = overviewQuery.data;
  const summary = overview?.summary;
  const dailySeries = overview?.dailySeries ?? [];
  const visitTypeBreakdown = overview?.visitTypeBreakdown ?? [];
  const feedbackSummary = overview?.feedbackSummary;
  const hasDailyTraffic = dailySeries.some((d) => d.totalJoined > 0);
  const peakHours = (peakHoursQuery.data?.hours ?? []).filter(
    (h) => h.arrivals > 0 || (h.hour >= 8 && h.hour <= 19),
  );
  const hasPeakTraffic = peakHours.some((h) => h.arrivals > 0);
  const recommendations = overview?.recommendations ?? [];
  const counters = utilizationQuery.data?.counters ?? [];
  const byService = waitingQuery.data?.byService ?? [];

  function handleExportCsv() {
    if (!dailySeries.length) return;
    const headers = [
      'Date',
      'Joined',
      'Completed',
      'No Show',
      'Cancelled',
      'Avg Wait (s)',
      'P90 Wait (s)',
      'SLA Compliance',
    ];
    const rows = dailySeries.map((d) =>
      [
        d.date,
        d.totalJoined,
        d.completedCount,
        d.noShowCount,
        d.cancelledCount,
        d.avgWaitSeconds,
        d.p90WaitSeconds,
        d.slaComplianceRate,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `queueflow-analytics-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Operations analytics"
        description="Track customer wait times, service pace, peak demand windows, and counter staffing health."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowMetricHelp((v) => !v)}>
              <HelpCircle className="h-3.5 w-3.5" />
              <span>{showMetricHelp ? 'Hide definitions' : 'Metric guide'}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={dailySeries.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </Button>
          </div>
        }
      />

      {showMetricHelp && (
        <AlertBanner
          tone="info"
          title="How QueueFlow measures performance"
          message={
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs">
              <li>
                <strong>Average &amp; P90 wait:</strong> Measured from ticket join until first
                counter call. P90 means 90% of visitors were called within that duration.
              </li>
              <li>
                <strong>Capacity health:</strong> Distinguishes missing counter setup (
                <code>Setup required</code>), offline desks (<code>Unavailable</code>), zero traffic
                (<code>Insufficient data</code>), and active Erlang load ratios.
              </li>
              <li>
                <strong>SLA compliance:</strong> Percentage of called tickets waited less than your
                configured target wait threshold.
              </li>
            </ul>
          }
        />
      )}

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--qf-text-muted)]">Quick range:</span>
            {[
              { label: 'Today', days: 0 },
              { label: 'Last 7 days', days: 6 },
              { label: 'Last 30 days', days: 29 },
            ].map((preset) => (
              <Button
                key={preset.label}
                size="sm"
                variant="outline"
                onClick={() => {
                  const range = dateRangePreset(preset.days);
                  setFromDate(range.from);
                  setToDate(range.to);
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium">Branch scope</label>
              <select
                value={branchFilter || (activeBranchId ?? 'ALL')}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setServiceFilter('');
                }}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm"
              >
                <option value="ALL">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Service</label>
              <select
                value={serviceFilter}
                disabled={!effectiveBranchId}
                onChange={(e) => setServiceFilter(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm disabled:opacity-60"
              >
                <option value="">All services</option>
                {(servicesQuery.data?.services ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">From</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">To</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Wait SLA target (min)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={Math.round(slaWaitSeconds / 60)}
                onChange={(e) =>
                  setSlaWaitSeconds(Math.max(60, (Number(e.target.value) || 5) * 60))
                }
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-sm"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Compact KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total check-ins"
          value={overviewQuery.isLoading ? '...' : (summary?.totalJoined ?? 0)}
          sublabel={
            summary
              ? `${summary.completedCount} completed · ${summary.activeWaitingCount} still waiting`
              : 'Selected period'
          }
          icon={Activity}
          tone="accent"
        />
        <MetricCard
          label="Average wait"
          value={
            overviewQuery.isLoading
              ? '...'
              : summary?.avgWaitSeconds != null
                ? formatDurationSeconds(summary.avgWaitSeconds)
                : 'No samples'
          }
          sublabel={
            summary?.p90WaitSeconds != null
              ? `P50: ${formatDurationSeconds(summary.p50WaitSeconds)} · P90: ${formatDurationSeconds(summary.p90WaitSeconds)}`
              : 'Available after tickets are called'
          }
          icon={Clock}
          tone="neutral"
        />
        <MetricCard
          label="Average handle time"
          value={
            overviewQuery.isLoading
              ? '...'
              : summary?.avgServiceDurationSeconds != null
                ? formatDurationSeconds(summary.avgServiceDurationSeconds)
                : 'No samples'
          }
          sublabel={
            summary?.throughputPerHour != null
              ? `${summary.throughputPerHour.toFixed(1)} tickets / hour throughput`
              : 'Measured across completed visits'
          }
          icon={TrendingUp}
          tone="success"
        />
        <MetricCard
          label="SLA & completion"
          value={
            overviewQuery.isLoading
              ? '...'
              : summary?.slaComplianceRate != null
                ? formatPercent(summary.slaComplianceRate)
                : 'No samples'
          }
          sublabel={
            summary?.completionRate != null
              ? `${formatPercent(summary.completionRate)} completion · ${formatPercent(summary.noShowRate)} no-show`
              : 'Need called tickets to compute SLA'
          }
          icon={Gauge}
          tone="neutral"
        />
      </div>

      {/* Feedback & Visit Channel Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Star className="h-4 w-4 text-amber-500" />
              <span>Visitor satisfaction</span>
            </CardTitle>
            <CardDescription>Post-visit star ratings submitted on digital tickets</CardDescription>
          </CardHeader>
          <CardContent>
            {feedbackSummary &&
            feedbackSummary.sampleCount > 0 &&
            feedbackSummary.averageRating != null ? (
              <div className="flex items-baseline gap-3">
                <p className="text-3xl font-bold tabular-nums">
                  {feedbackSummary.averageRating.toFixed(2)} / 5
                </p>
                <span className="text-xs text-[var(--qf-text-muted)]">
                  from {feedbackSummary.sampleCount} completed visit rating
                  {feedbackSummary.sampleCount === 1 ? '' : 's'}
                </span>
              </div>
            ) : (
              <p className="text-xs text-[var(--qf-text-muted)]">
                No post-visit ratings submitted in this date range yet.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Check-in channels</CardTitle>
            <CardDescription>Walk-in vs appointment vs kiosk volume</CardDescription>
          </CardHeader>
          <CardContent>
            {visitTypeBreakdown.length === 0 ? (
              <p className="text-xs text-[var(--qf-text-muted)]">
                No check-ins recorded in this window.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {visitTypeBreakdown.map((item) => (
                  <div
                    key={item.visitType}
                    className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-2.5"
                  >
                    <p className="text-[11px] font-medium text-[var(--qf-text-muted)]">
                      {item.visitType.replace(/_/g, ' ')}
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">{item.count}</p>
                    <p className="text-[11px] text-[var(--qf-text-muted)]">
                      {item.completedCount} completed
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Daily check-ins vs completed</CardTitle>
              <CardDescription>Volume breakdown over selected dates</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!hasDailyTraffic ? (
              <EmptyState
                title="No ticket traffic in this range"
                description="Try selecting a wider date range or open a queue to start collecting traffic."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySeries}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--qf-border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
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
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="totalJoined"
                      name="Joined"
                      fill="var(--qf-accent)"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completedCount"
                      name="Completed"
                      fill="#10B981"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Peak hours profile</CardTitle>
              <CardDescription>Check-ins distributed by hour of day</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!hasPeakTraffic ? (
              <EmptyState
                title="No hourly arrival data yet"
                description="Peak-hour demand curves appear once customers join queues during this window."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={peakHours}>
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
                      name="Arrivals"
                      fill="var(--qf-terracotta)"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Honest Capacity & Staffing Health */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Service capacity &amp; staffing health</CardTitle>
            <CardDescription>
              Services without assigned counters or online staff are flagged transparently rather
              than reported as healthy.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={recommendations}
            getRowKey={(r) => r.serviceId}
            emptyState={
              <p className="text-xs text-[var(--qf-text-muted)]">
                No active services found for this filter.
              </p>
            }
            columns={[
              {
                key: 'service',
                header: 'Service',
                cell: (r) => (
                  <div>
                    <p className="font-medium">
                      {r.serviceCode} · {r.serviceName}
                    </p>
                    <p className="text-xs text-[var(--qf-text-muted)]">{r.branchName}</p>
                  </div>
                ),
              },
              {
                key: 'counters',
                header: 'Counters (Online / Assigned)',
                align: 'right',
                cell: (r) => (
                  <span className="font-medium tabular-nums">
                    {r.onlineCountersCount} / {r.eligibleCountersCount}
                  </span>
                ),
              },
              {
                key: 'demand',
                header: 'Arrivals / Recommended',
                align: 'right',
                cell: (r) => (
                  <span className="text-xs text-[var(--qf-text-muted)] tabular-nums">
                    {r.totalJoinedInWindow} joined · rec {r.recommendedCounters} counter(s)
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Health state',
                cell: (r) => {
                  const meta = CAPACITY_META[r.status] ?? {
                    label: r.status,
                    tone: 'neutral' as BadgeTone,
                    detail: '',
                  };
                  return (
                    <div className="space-y-1">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <p className="text-[11px] text-[var(--qf-text-muted)]">{meta.detail}</p>
                    </div>
                  );
                },
              },
            ]}
          />
        </CardContent>
      </Card>

      {/* Wait Times by Service & Counter Utilization */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Wait time by service</CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable
              rows={byService}
              getRowKey={(s) => s.serviceId}
              emptyState={
                <p className="text-xs text-[var(--qf-text-muted)]">
                  No service-level wait time samples in this range.
                </p>
              }
              columns={[
                {
                  key: 'svc',
                  header: 'Service',
                  cell: (s) => (
                    <div>
                      <p className="font-medium">{s.serviceName}</p>
                      <p className="text-xs text-[var(--qf-text-muted)]">{s.branchName}</p>
                    </div>
                  ),
                },
                {
                  key: 'avg',
                  header: 'Avg wait',
                  align: 'right',
                  cell: (s) => (
                    <span className="tabular-nums">{formatDurationSeconds(s.avgWaitSeconds)}</span>
                  ),
                },
                {
                  key: 'p90',
                  header: 'P90 wait',
                  align: 'right',
                  cell: (s) => (
                    <span className="tabular-nums">{formatDurationSeconds(s.p90WaitSeconds)}</span>
                  ),
                },
                {
                  key: 'sla',
                  header: 'SLA',
                  align: 'right',
                  cell: (s) => (
                    <span className="tabular-nums">{formatPercent(s.slaComplianceRate)}</span>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Counter utilization</CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable
              rows={counters}
              getRowKey={(c) => c.counterId}
              emptyState={
                <p className="text-xs text-[var(--qf-text-muted)]">
                  No active counters in this filter.
                </p>
              }
              columns={[
                {
                  key: 'ctr',
                  header: 'Counter',
                  cell: (c) => (
                    <div>
                      <p className="font-medium">{c.counterName}</p>
                      <p className="text-xs text-[var(--qf-text-muted)]">{c.branchName}</p>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  cell: (c) => <StatusBadge status={c.status} />,
                },
                {
                  key: 'served',
                  header: 'Served',
                  align: 'right',
                  cell: (c) => <span className="tabular-nums">{c.ticketsServed}</span>,
                },
                {
                  key: 'util',
                  header: 'Utilization',
                  align: 'right',
                  cell: (c) => (
                    <span className="font-medium tabular-nums">
                      {formatPercent(c.utilizationRatio)}
                    </span>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
