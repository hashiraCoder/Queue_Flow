import { QUEUE_STATUS, type QueueDto } from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Pause, Play, Plus, Square, UserPlus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { DynamicIntakeInputs } from '../../components/DynamicIntakeInputs';
import { StatusBadge } from '../../components/StatusBadge';
import {
  AlertBanner,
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
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription';
import {
  createServiceQueue,
  joinQueue,
  listBranchQueues,
  listBranchServices,
  listBranchStaff,
  transitionQueueState,
} from '../../lib/api-client';
import { formatShortDate } from '../../lib/format';

export function LiveQueuesPage() {
  const queryClient = useQueryClient();
  const { activeBranch, activeBranchId, activeIndustry, canManageOrg } = useWorkspace();
  const [newQueueServiceId, setNewQueueServiceId] = useState('');
  const [newQueueName, setNewQueueName] = useState('');
  const [walkInQueueId, setWalkInQueueId] = useState('');
  const [walkInGuestName, setWalkInGuestName] = useState('');
  const [walkInPreferredStaffId, setWalkInPreferredStaffId] = useState('');
  const [walkInIntake, setWalkInIntake] = useState<Record<string, string | boolean>>({});
  const [createdWalkInTicket, setCreatedWalkInTicket] = useState<{
    id: string;
    displayToken: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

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

  const rooms = useMemo(
    () => (activeBranchId ? [`branch:${activeBranchId}`] : []),
    [activeBranchId],
  );
  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms,
    enabled: rooms.length > 0,
    onEvent: () =>
      void queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] }),
    onSnapshotRecovery: async () => {
      await queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] });
    },
  });

  const services = useMemo(
    () => servicesQuery.data?.services ?? [],
    [servicesQuery.data?.services],
  );
  const queues = useMemo(() => queuesQuery.data?.queues ?? [], [queuesQuery.data?.queues]);
  const serviceMap = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

  const effectiveServiceId = newQueueServiceId || services[0]?.id || '';

  const openQueues = useMemo(() => queues.filter((q) => q.status === QUEUE_STATUS.OPEN), [queues]);
  const effectiveWalkInQueue = useMemo(
    () => openQueues.find((q) => q.id === walkInQueueId) ?? openQueues[0] ?? null,
    [openQueues, walkInQueueId],
  );
  const walkInService = effectiveWalkInQueue
    ? (serviceMap.get(effectiveWalkInQueue.serviceId) ?? null)
    : null;
  const staffList = staffQuery.data?.staff ?? [];

  const createMutation = useMutation({
    mutationFn: () =>
      createServiceQueue(effectiveServiceId, { name: newQueueName.trim() || 'Main Queue' }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] });
      setNewQueueName('');
      setFeedback({ tone: 'success', message: `Created queue "${data.queue.name}".` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const walkInMutation = useMutation({
    mutationFn: () =>
      joinQueue(effectiveWalkInQueue!.id, crypto.randomUUID(), {
        customerDisplayName: walkInGuestName.trim() || undefined,
        preferredStaffId: walkInPreferredStaffId || undefined,
        intakeData: Object.keys(walkInIntake).length > 0 ? walkInIntake : undefined,
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] });
      setWalkInGuestName('');
      setWalkInPreferredStaffId('');
      setWalkInIntake({});
      setCreatedWalkInTicket({ id: data.ticket.id, displayToken: data.ticket.displayToken });
      setFeedback({
        tone: 'success',
        message: `Issued walk-in ticket ${data.ticket.displayToken}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const transitionMutation = useMutation({
    mutationFn: ({
      queueId,
      action,
    }: {
      queueId: string;
      action: 'open' | 'pause' | 'resume' | 'close';
    }) => transitionQueueState(queueId, action),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] });
      setFeedback({
        tone: 'success',
        message: `Queue "${data.queue.name}" is now ${data.queue.status.toLowerCase()}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Live queues"
        description={
          activeBranch
            ? `Monitor and control active queues at ${activeBranch.name}.`
            : 'Select a branch to manage live queues.'
        }
        actions={
          <ConnectionBadge
            connectionState={connectionState}
            lastUpdatedAt={lastUpdatedAt}
            onRefresh={() =>
              void queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] })
            }
          />
        }
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {canManageOrg && activeBranchId && services.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Open a new service queue</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="grid gap-3 sm:grid-cols-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium">Service</label>
                <select
                  value={effectiveServiceId}
                  onChange={(e) => setNewQueueServiceId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                >
                  {services.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.code} · {svc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Queue label</label>
                <input
                  required
                  value={newQueueName}
                  onChange={(e) => setNewQueueName(e.target.value)}
                  placeholder="Afternoon Desk"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" loading={createMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  <span>Create queue</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {openQueues.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[var(--qf-accent)]" />
                <span>
                  Reception / staff-assisted walk-in check-in (
                  {activeIndustry.terminology.customerLabel})
                </span>
              </CardTitle>
              {createdWalkInTicket && (
                <Link
                  to={`/t/${createdWalkInTicket.id}`}
                  className="font-mono text-xs font-semibold text-[var(--qf-accent)] hover:underline"
                >
                  Open pass {createdWalkInTicket.displayToken}
                </Link>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                walkInMutation.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Open queue</label>
                  <select
                    value={effectiveWalkInQueue?.id ?? ''}
                    onChange={(e) => {
                      setWalkInQueueId(e.target.value);
                      setWalkInIntake({});
                    }}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  >
                    {openQueues.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name} ({q.waitingCount} waiting)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    {activeIndustry.terminology.customerLabel} name (optional)
                  </label>
                  <input
                    value={walkInGuestName}
                    onChange={(e) => setWalkInGuestName(e.target.value)}
                    placeholder={`Walk-in ${activeIndustry.terminology.customerLabel.toLowerCase()} name`}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Preferred {activeIndustry.terminology.staffLabel.toLowerCase()} (optional)
                  </label>
                  <select
                    value={walkInPreferredStaffId}
                    onChange={(e) => setWalkInPreferredStaffId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  >
                    <option value="">First available</option>
                    {staffList
                      .filter(
                        (st) =>
                          st.isActive &&
                          (!walkInService || st.serviceIds.includes(walkInService.id)),
                      )
                      .map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.displayName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {walkInService?.intakeFields && walkInService.intakeFields.length > 0 && (
                <DynamicIntakeInputs
                  idPrefix="staff-walkin-intake"
                  fields={walkInService.intakeFields}
                  values={walkInIntake}
                  onChange={(key, val) => setWalkInIntake((p) => ({ ...p, [key]: val }))}
                />
              )}

              <Button type="submit" loading={walkInMutation.isPending}>
                <UserPlus className="h-4 w-4" />
                <span>Issue walk-in ticket</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable<QueueDto>
        rows={queues}
        getRowKey={(q) => q.id}
        emptyState={
          <EmptyState
            icon={Activity}
            title="No queues created yet"
            description="Create a queue above after configuring at least one service."
          />
        }
        columns={[
          {
            key: 'queue',
            header: 'Queue / Service',
            cell: (q) => (
              <div>
                <p className="font-medium">{q.name}</p>
                <p className="text-xs text-[var(--qf-text-muted)]">
                  {serviceMap.get(q.serviceId)?.name ?? 'Service'}
                </p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'State',
            cell: (q) => <StatusBadge status={q.status} />,
          },
          {
            key: 'counts',
            header: 'Waiting / Called / Serving',
            align: 'right',
            cell: (q) => (
              <span className="font-medium tabular-nums">
                {q.waitingCount} / {q.calledCount} / {q.servingCount}
              </span>
            ),
          },
          {
            key: 'opened',
            header: 'Opened',
            cell: (q) => (
              <span className="text-xs text-[var(--qf-text-muted)]">
                {q.openedAt ? formatShortDate(q.openedAt) : 'Not opened'}
              </span>
            ),
          },
          {
            key: 'actions',
            header: 'Controls',
            align: 'right',
            cell: (q) => {
              if (!canManageOrg)
                return <span className="text-xs text-[var(--qf-text-muted)]">View only</span>;
              const isRowPending =
                transitionMutation.isPending && transitionMutation.variables?.queueId === q.id;
              const pendingAction = isRowPending ? transitionMutation.variables?.action : null;
              return (
                <div className="flex justify-end gap-1.5">
                  {q.status === QUEUE_STATUS.CLOSED && (
                    <Button
                      size="sm"
                      variant="success"
                      disabled={isRowPending}
                      loading={pendingAction === 'open'}
                      onClick={() => transitionMutation.mutate({ queueId: q.id, action: 'open' })}
                    >
                      <Play className="h-3 w-3" />
                      <span>Open</span>
                    </Button>
                  )}
                  {q.status === QUEUE_STATUS.OPEN && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isRowPending}
                      loading={pendingAction === 'pause'}
                      onClick={() => transitionMutation.mutate({ queueId: q.id, action: 'pause' })}
                    >
                      <Pause className="h-3 w-3" />
                      <span>Pause</span>
                    </Button>
                  )}
                  {q.status === QUEUE_STATUS.PAUSED && (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={isRowPending}
                      loading={pendingAction === 'resume'}
                      onClick={() => transitionMutation.mutate({ queueId: q.id, action: 'resume' })}
                    >
                      <Play className="h-3 w-3" />
                      <span>Resume</span>
                    </Button>
                  )}
                  {q.status !== QUEUE_STATUS.CLOSED && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isRowPending}
                      loading={pendingAction === 'close'}
                      onClick={() => transitionMutation.mutate({ queueId: q.id, action: 'close' })}
                    >
                      <Square className="h-3 w-3" />
                      <span>Close</span>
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
