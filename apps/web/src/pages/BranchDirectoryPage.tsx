import {
  BRANCH_OPERATIONAL_STATUS,
  QUEUE_STATUS,
  STAFF_AVAILABILITY_STATUS,
} from '@queueflow/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Monitor,
  QrCode,
  Ticket,
  UserCheck,
  Users,
} from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { DynamicIntakeInputs } from '../components/DynamicIntakeInputs';
import { StatusBadge } from '../components/StatusBadge';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  QrPreviewCard,
} from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useRealtimeSubscription } from '../hooks/useRealtimeSubscription';
import {
  ApiClientError,
  getPublicBranchDirectory,
  joinQueue,
  startGuestSession,
} from '../lib/api-client';
import { formatDurationSeconds, formatServiceFee } from '../lib/format';

export function BranchDirectoryPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { auth, refreshAuth } = useAuth();

  const [joiningQueueId, setJoiningQueueId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  // Per-service draft state keyed by serviceId
  const [guestNameByService, setGuestNameByService] = useState<Record<string, string>>({});
  const [preferredStaffByService, setPreferredStaffByService] = useState<Record<string, string>>(
    {},
  );
  const [intakeByService, setIntakeByService] = useState<
    Record<string, Record<string, string | boolean>>
  >({});

  const attemptKeysRef = useRef<Map<string, string>>(new Map());

  const directoryQuery = useQuery({
    queryKey: ['public', 'branch-directory', slug],
    queryFn: () => getPublicBranchDirectory(slug),
    enabled: Boolean(slug),
  });

  const handleSnapshotRecovery = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['public', 'branch-directory', slug] });
  }, [queryClient, slug]);

  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms: slug ? [`display:${slug}`] : [],
    enabled: Boolean(slug),
    onEvent: () => {
      void queryClient.invalidateQueries({ queryKey: ['public', 'branch-directory', slug] });
    },
    onSnapshotRecovery: handleSnapshotRecovery,
  });

  async function handleJoin(serviceId: string, queueId: string) {
    setJoinError(null);
    setJoiningQueueId(queueId);

    const customerDisplayName = (guestNameByService[serviceId] ?? '').trim() || undefined;
    const preferredStaffId = preferredStaffByService[serviceId] || undefined;
    const rawIntake = intakeByService[serviceId];
    const intakeData = rawIntake && Object.keys(rawIntake).length > 0 ? rawIntake : undefined;

    try {
      if (!auth?.authenticated) {
        await startGuestSession(customerDisplayName || 'Visitor');
        await refreshAuth();
      }

      let idempotencyKey = attemptKeysRef.current.get(queueId);
      if (!idempotencyKey) {
        idempotencyKey = crypto.randomUUID();
        attemptKeysRef.current.set(queueId, idempotencyKey);
      }

      const res = await joinQueue(queueId, idempotencyKey, {
        customerDisplayName,
        preferredStaffId,
        intakeData,
      });
      attemptKeysRef.current.delete(queueId);
      await queryClient.invalidateQueries({ queryKey: ['tickets', 'my'] });
      navigate(`/t/${res.ticket.id}`);
    } catch (err) {
      setJoinError(err instanceof ApiClientError ? err.message : 'Unable to join queue right now.');
    } finally {
      setJoiningQueueId(null);
    }
  }

  if (directoryQuery.isLoading) {
    return (
      <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
        Loading available services...
      </div>
    );
  }

  if (directoryQuery.isError || !directoryQuery.data) {
    return (
      <EmptyState
        icon={MapPin}
        title="Service location not found"
        description="This check-in link may have expired or moved. Browse active locations instead."
        action={
          <Link
            to="/"
            className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
          >
            Browse all locations
          </Link>
        }
      />
    );
  }

  const { organization, branch, services, staff } = directoryQuery.data;
  const branchAcceptsWalkIns = branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.OPEN;
  const staffSingular = organization.template.terminology.staffLabel;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/business/${organization.slug}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[var(--qf-accent)] hover:underline"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>{organization.name}</span>
                </Link>
                <Badge tone="neutral">{organization.template.displayName}</Badge>
                <Badge
                  tone={
                    branchAcceptsWalkIns
                      ? 'success'
                      : branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.CLOSED
                        ? 'critical'
                        : 'warning'
                  }
                >
                  {branchAcceptsWalkIns
                    ? 'Open for check-in'
                    : branch.operationalStatus.replace(/_/g, ' ')}
                </Badge>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--qf-text)]">
                {branch.name}
              </h1>
              <p className="flex items-center gap-1.5 text-xs text-[var(--qf-text-muted)]">
                <MapPin className="h-3.5 w-3.5" />
                <span>{branch.address || `Local time: ${branch.timezone}`}</span>
                {branch.contactPhone && <span>· {branch.contactPhone}</span>}
              </p>
              {branch.customerInstructions && (
                <p className="flex items-start gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] px-3 py-2 text-xs text-[var(--qf-text)]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--qf-accent)]" />
                  <span>{branch.customerInstructions}</span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowQr((v) => !v)}>
                <QrCode className="h-3.5 w-3.5" />
                <span>{showQr ? 'Hide QR' : 'Share QR'}</span>
              </Button>
              <Link
                to={`/display/${branch.slug}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Lobby screen</span>
              </Link>
            </div>
          </div>

          {!branchAcceptsWalkIns && (
            <AlertBanner
              tone="warning"
              message={
                branch.temporaryClosureReason
                  ? `Check-in unavailable (${branch.operationalStatus.replace(/_/g, ' ')}): ${branch.temporaryClosureReason}`
                  : `This location is currently ${branch.operationalStatus.replace(/_/g, ' ').toLowerCase()}.`
              }
            />
          )}

          <ConnectionBadge
            connectionState={connectionState}
            lastUpdatedAt={lastUpdatedAt}
            onRefresh={() => void handleSnapshotRecovery()}
          />

          {showQr && (
            <QrPreviewCard
              title={`Scan to join ${branch.name}`}
              subtitle="Share this code or link so visitors can take a ticket directly."
              path={`/b/${branch.slug}`}
            />
          )}
        </CardContent>
      </Card>

      {joinError && (
        <AlertBanner tone="critical" message={joinError} onDismiss={() => setJoinError(null)} />
      )}

      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--qf-text)]">Choose a service</h2>
        {services.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title="No active services available"
            description="This branch has not enabled walk-in services yet. Check with reception or try again later."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {services.map((service) => {
              const queue = service.openQueue;
              const isOpen =
                branchAcceptsWalkIns &&
                service.walkInEnabled &&
                queue?.status === QUEUE_STATUS.OPEN;
              const formattedPrice = formatServiceFee(service.priceMinor, service.currency);
              const eligibleStaff = staff.filter(
                (st) =>
                  st.serviceIds.includes(service.id) &&
                  st.status !== STAFF_AVAILABILITY_STATUS.OFF_DUTY &&
                  st.status !== STAFF_AVAILABILITY_STATUS.UNAVAILABLE,
              );
              const activeFields = (service.intakeFields ?? []).filter((f) => f.isActive);
              const serviceIntake = intakeByService[service.id] ?? {};

              return (
                <Card key={service.id} className="flex flex-col justify-between">
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="accent">{service.code}</Badge>
                          <h3 className="text-base font-semibold text-[var(--qf-text)]">
                            {service.name}
                          </h3>
                          {service.category && <Badge tone="neutral">{service.category}</Badge>}
                          {formattedPrice && <Badge tone="success">{formattedPrice}</Badge>}
                        </div>
                        {service.description && (
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--qf-text-muted)]">
                            {service.description}
                          </p>
                        )}
                      </div>
                      {queue ? (
                        <StatusBadge status={queue.status} />
                      ) : (
                        <StatusBadge status="CLOSED" />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--qf-text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        <span>~{formatDurationSeconds(service.defaultDurationSeconds)} avg</span>
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Users className="h-3.5 w-3.5" />
                        <span>
                          {queue ? `${queue.waitingCount} waiting` : 'Queue currently closed'}
                        </span>
                      </span>
                    </div>

                    {service.requiredDocuments.length > 0 && (
                      <div className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-2.5 text-xs">
                        <p className="mb-1 flex items-center gap-1 font-semibold text-[var(--qf-text)]">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                          <span>Please keep ready</span>
                        </p>
                        <ul className="list-disc space-y-0.5 pl-4 text-[var(--qf-text-muted)]">
                          {service.requiredDocuments.map((doc) => (
                            <li key={doc}>{doc}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {service.customerInstructions && (
                      <p className="text-xs italic text-[var(--qf-text-muted)]">
                        {service.customerInstructions}
                      </p>
                    )}

                    {isOpen && (
                      <div className="space-y-2.5 border-t border-[var(--qf-border)] pt-3">
                        {service.allowStaffSelection && eligibleStaff.length > 0 && (
                          <div>
                            <label
                              htmlFor={`staff-${service.id}`}
                              className="mb-1 flex items-center gap-1 text-xs font-medium text-[var(--qf-text)]"
                            >
                              <UserCheck className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                              <span>Preferred {staffSingular.toLowerCase()} (optional)</span>
                            </label>
                            <select
                              id={`staff-${service.id}`}
                              value={preferredStaffByService[service.id] ?? ''}
                              onChange={(e) =>
                                setPreferredStaffByService((prev) => ({
                                  ...prev,
                                  [service.id]: e.target.value,
                                }))
                              }
                              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs"
                            >
                              <option value="">
                                First available {staffSingular.toLowerCase()}
                              </option>
                              {eligibleStaff.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.displayName}
                                  {st.title ? ` (${st.title})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {activeFields.length > 0 && (
                          <div className="space-y-2">
                            <div>
                              <label
                                htmlFor={`guest-name-${service.id}`}
                                className="mb-1 block text-xs font-medium"
                              >
                                Your name (optional)
                              </label>
                              <input
                                id={`guest-name-${service.id}`}
                                value={guestNameByService[service.id] ?? ''}
                                onChange={(e) =>
                                  setGuestNameByService((prev) => ({
                                    ...prev,
                                    [service.id]: e.target.value,
                                  }))
                                }
                                placeholder={`Enter ${organization.template.terminology.customerLabel.toLowerCase()} name`}
                                className="h-8 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs"
                              />
                            </div>

                            <DynamicIntakeInputs
                              idPrefix={`intake-${service.id}`}
                              fields={activeFields}
                              values={serviceIntake}
                              onChange={(key, nextVal) =>
                                setIntakeByService((prev) => ({
                                  ...prev,
                                  [service.id]: {
                                    ...(prev[service.id] ?? {}),
                                    [key]: nextVal,
                                  },
                                }))
                              }
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>

                  <div className="space-y-2 border-t border-[var(--qf-border)] px-5 py-3">
                    <Button
                      className="w-full"
                      disabled={!isOpen || Boolean(joiningQueueId)}
                      loading={joiningQueueId === queue?.id}
                      onClick={() => queue && void handleJoin(service.id, queue.id)}
                    >
                      <Ticket className="h-4 w-4" />
                      <span>
                        {joiningQueueId === queue?.id
                          ? 'Joining queue...'
                          : isOpen
                            ? 'Take a ticket'
                            : queue?.status === QUEUE_STATUS.PAUSED
                              ? 'Queue temporarily paused'
                              : !branchAcceptsWalkIns
                                ? 'Location unavailable'
                                : 'Queue closed'}
                      </span>
                    </Button>
                    <Link
                      to={`/b/${branch.slug}/service/${service.slug}`}
                      className="inline-flex w-full items-center justify-center gap-1 text-xs font-medium text-[var(--qf-accent)] hover:underline"
                    >
                      <span>Open service details</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
