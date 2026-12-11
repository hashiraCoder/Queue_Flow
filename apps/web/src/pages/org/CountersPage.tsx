import {
  COUNTER_STATUS,
  QUEUE_STATUS,
  type CounterDto,
  type CounterStatus,
} from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, MonitorPlay, Play, Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/StatusBadge';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  EmptyState,
  PageHeader,
} from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import {
  createBranchCounter,
  listBranchCounters,
  listBranchQueues,
  listBranchServices,
  updateCounterStatus,
} from '../../lib/api-client';
import { ensureServiceQueueOpen, findBestServiceQueue } from '../../lib/queue-helpers';

export function CountersPage() {
  const queryClient = useQueryClient();
  const { activeBranch, activeBranchId, canManageOrg } = useWorkspace();

  const [counterName, setCounterName] = useState('');
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const servicesQuery = useQuery({
    queryKey: ['branch-services', activeBranchId],
    queryFn: () => listBranchServices(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const countersQuery = useQuery({
    queryKey: ['branch-counters', activeBranchId],
    queryFn: () => listBranchCounters(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const queuesQuery = useQuery({
    queryKey: ['branch-queues', activeBranchId],
    queryFn: () => listBranchQueues(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });

  const services = useMemo(
    () => servicesQuery.data?.services ?? [],
    [servicesQuery.data?.services],
  );
  const counters = useMemo(
    () => countersQuery.data?.counters ?? [],
    [countersQuery.data?.counters],
  );
  const queues = useMemo(() => queuesQuery.data?.queues ?? [], [queuesQuery.data?.queues]);
  const serviceMap = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const assignedClosedServices = useMemo(() => {
    const assignedServiceIds = new Set(counters.flatMap((c) => c.serviceIds));
    return services.filter((svc) => {
      if (!svc.isActive || !svc.walkInEnabled || !assignedServiceIds.has(svc.id)) return false;
      return findBestServiceQueue(svc.id, queues)?.status !== QUEUE_STATUS.OPEN;
    });
  }, [counters, queues, services]);

  const openQueuesMutation = useMutation({
    mutationFn: async (targets: typeof assignedClosedServices) => {
      for (const svc of targets) {
        await ensureServiceQueueOpen(svc, queues);
      }
      return targets;
    },
    onSuccess: async (targets) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] }),
        queryClient.invalidateQueries({ queryKey: ['public'] }),
      ]);
      setFeedback({
        tone: 'success',
        message: `Walk-in queue is now OPEN for ${targets.map((t) => t.name).join(', ')}. Visitors can now check in.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createBranchCounter(activeBranchId!, {
        name: counterName.trim(),
        serviceIds: selectedServices,
        activeServiceId: selectedServices[0] ?? null,
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-counters', activeBranchId] });
      setCounterName('');
      setSelectedServices([]);
      setFeedback({ tone: 'success', message: `Added counter "${data.counter.name}".` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const statusMutation = useMutation({
    mutationFn: ({
      counterId,
      status,
      activeServiceId,
      breakRequested,
    }: {
      counterId: string;
      status: CounterStatus;
      activeServiceId?: string | null;
      breakRequested?: boolean;
    }) => updateCounterStatus(counterId, { status, activeServiceId, breakRequested }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-counters', activeBranchId] });
      setFeedback({
        tone: 'success',
        message: `${data.counter.name} updated to ${data.counter.status.toLowerCase()}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Management"
        title="Counters & assignments"
        description={
          activeBranch
            ? `Assign eligible services and manage counter availability for ${activeBranch.name}.`
            : 'Select a branch to manage counters.'
        }
        actions={
          <Link
            to="/operator"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
          >
            <MonitorPlay className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
            <span>Open Counter Desk</span>
          </Link>
        }
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {queuesQuery.isSuccess && assignedClosedServices.length > 0 && (
        <AlertBanner
          tone="warning"
          title="Walk-in queue is still closed for visitors"
          message={`Counter availability only marks a desk ready for staff. Visitors cannot join until a live queue is OPEN for: ${assignedClosedServices.map((s) => s.name).join(', ')}.`}
          action={
            canManageOrg ? (
              <Button
                size="sm"
                loading={openQueuesMutation.isPending}
                onClick={() => openQueuesMutation.mutate(assignedClosedServices)}
              >
                <Play className="h-3.5 w-3.5" />
                <span>Open walk-in {assignedClosedServices.length === 1 ? 'queue' : 'queues'}</span>
              </Button>
            ) : undefined
          }
        />
      )}

      {canManageOrg && activeBranchId && (
        <Card>
          <CardHeader>
            <CardTitle>Add service counter</CardTitle>
          </CardHeader>
          <CardContent>
            {services.length === 0 ? (
              <p className="text-xs text-[var(--qf-text-muted)]">
                Add at least one service first before creating a counter.
              </p>
            ) : (
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  createMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="max-w-sm">
                  <label className="mb-1 block text-xs font-medium">Counter name</label>
                  <input
                    required
                    value={counterName}
                    onChange={(e) => setCounterName(e.target.value)}
                    placeholder="Counter 02"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs font-medium">Assigned services</p>
                  <div className="flex flex-wrap gap-2">
                    {services.map((svc) => {
                      const checked = selectedServices.includes(svc.id);
                      return (
                        <label
                          key={svc.id}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                            checked
                              ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                              : 'border-[var(--qf-border)] bg-[var(--qf-surface)] text-[var(--qf-text)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedServices((prev) =>
                                prev.includes(svc.id)
                                  ? prev.filter((id) => id !== svc.id)
                                  : [...prev, svc.id],
                              )
                            }
                          />
                          <span>
                            {svc.code} · {svc.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={selectedServices.length === 0}
                  loading={createMutation.isPending}
                >
                  <Plus className="h-4 w-4" />
                  <span>Create counter</span>
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      <DataTable<CounterDto>
        rows={counters}
        getRowKey={(c) => c.id}
        emptyState={
          <EmptyState
            icon={ListChecks}
            title="No counters configured"
            description="Create a counter above and assign at least one service to begin serving queues."
          />
        }
        columns={[
          {
            key: 'name',
            header: 'Counter',
            cell: (c) => (
              <div>
                <p className="font-medium">{c.name}</p>
                {c.breakRequested && <Badge tone="warning">Break requested</Badge>}
              </div>
            ),
          },
          {
            key: 'services',
            header: 'Eligible services',
            cell: (c) => (
              <div className="flex flex-wrap gap-1">
                {c.serviceIds.map((sid) => {
                  const svc = serviceMap.get(sid);
                  return (
                    <Badge key={sid} tone={sid === c.activeServiceId ? 'accent' : 'neutral'}>
                      {svc ? `${svc.code} · ${svc.name}` : sid.slice(0, 6)}
                    </Badge>
                  );
                })}
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            cell: (c) => <StatusBadge status={c.status} />,
          },
          {
            key: 'actions',
            header: 'Availability',
            align: 'right',
            cell: (c) => {
              if (!canManageOrg) return null;
              const isRowPending =
                statusMutation.isPending && statusMutation.variables?.counterId === c.id;
              const pendingTargetStatus = isRowPending ? statusMutation.variables?.status : null;
              return (
                <div className="flex justify-end gap-1.5">
                  {c.status !== COUNTER_STATUS.AVAILABLE && c.status !== COUNTER_STATUS.BUSY && (
                    <Button
                      size="sm"
                      variant="success"
                      disabled={isRowPending}
                      loading={pendingTargetStatus === COUNTER_STATUS.AVAILABLE}
                      onClick={() =>
                        statusMutation.mutate({
                          counterId: c.id,
                          status: COUNTER_STATUS.AVAILABLE,
                          activeServiceId: c.activeServiceId ?? c.serviceIds[0] ?? null,
                          breakRequested: false,
                        })
                      }
                    >
                      Set Available
                    </Button>
                  )}
                  {c.status === COUNTER_STATUS.AVAILABLE && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isRowPending}
                      loading={pendingTargetStatus === COUNTER_STATUS.BREAK}
                      onClick={() =>
                        statusMutation.mutate({
                          counterId: c.id,
                          status: COUNTER_STATUS.BREAK,
                          breakRequested: false,
                        })
                      }
                    >
                      Break
                    </Button>
                  )}
                  {c.status !== COUNTER_STATUS.OFFLINE && c.status !== COUNTER_STATUS.BUSY && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isRowPending}
                      loading={pendingTargetStatus === COUNTER_STATUS.OFFLINE}
                      onClick={() =>
                        statusMutation.mutate({
                          counterId: c.id,
                          status: COUNTER_STATUS.OFFLINE,
                          breakRequested: false,
                        })
                      }
                    >
                      Offline
                    </Button>
                  )}
                </div>
              );
            },
          },
        ]}
      />
    </div>
  );
}
