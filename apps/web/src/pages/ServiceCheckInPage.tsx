import {
  BRANCH_OPERATIONAL_STATUS,
  QUEUE_STATUS,
  STAFF_AVAILABILITY_STATUS,
  type AppointmentDto,
} from '@queueflow/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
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
  createAppointment,
  getPublicBranchDirectory,
  getPublicServiceSlots,
  joinQueue,
  startGuestSession,
} from '../lib/api-client';
import { formatDurationSeconds, formatServiceFee, formatShortDate } from '../lib/format';

export function ServiceCheckInPage() {
  const { slug = '', serviceSlug = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { auth, refreshAuth } = useAuth();

  const [customerDisplayName, setCustomerDisplayName] = useState('');
  const [preferredStaffId, setPreferredStaffId] = useState('');
  const [intakeValues, setIntakeValues] = useState<Record<string, string | boolean>>({});
  const [mode, setMode] = useState<'walkin' | 'appointment'>('walkin');
  const [aptDate, setAptDate] = useState(() => {
    const d = new Date(Date.now() + 24 * 3600_000);
    return d.toISOString().slice(0, 10);
  });
  const [selectedSlotStartsAt, setSelectedSlotStartsAt] = useState('');
  const [bookedApt, setBookedApt] = useState<AppointmentDto | null>(null);
  const [joining, setJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const attemptKeyRef = useRef<string | null>(null);

  const directoryQuery = useQuery({
    queryKey: ['public', 'branch-directory', slug],
    queryFn: () => getPublicBranchDirectory(slug),
    enabled: Boolean(slug),
  });

  const directory = directoryQuery.data;
  const service = directory?.services.find((s) => s.slug === serviceSlug);

  const slotsQuery = useQuery({
    queryKey: ['public', 'service-slots', slug, service?.id, aptDate, preferredStaffId],
    queryFn: () =>
      getPublicServiceSlots(slug, {
        serviceId: service!.id,
        date: aptDate,
        staffId: preferredStaffId || undefined,
      }),
    enabled: Boolean(slug && service?.id && service.appointmentsEnabled && mode === 'appointment'),
  });

  const handleSnapshotRecovery = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['public', 'branch-directory', slug] });
  }, [queryClient, slug]);

  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms: slug ? [`display:${slug}`] : [],
    enabled: Boolean(slug),
    onEvent: () =>
      void queryClient.invalidateQueries({ queryKey: ['public', 'branch-directory', slug] }),
    onSnapshotRecovery: handleSnapshotRecovery,
  });

  if (directoryQuery.isLoading) {
    return (
      <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
        Loading service check-in details...
      </div>
    );
  }

  if (directoryQuery.isError || !directory || !service) {
    return (
      <EmptyState
        icon={Ticket}
        title="Service not found"
        description="This check-in service link is unavailable or has moved."
        action={
          <Link
            to={slug ? `/b/${slug}` : '/directory'}
            className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
          >
            Back to services
          </Link>
        }
      />
    );
  }

  const { organization, branch, staff } = directory;
  const queue = service.openQueue;
  const branchOpen = branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.OPEN;
  const isOpen = branchOpen && service.walkInEnabled && queue?.status === QUEUE_STATUS.OPEN;
  const feeLabel = formatServiceFee(service.priceMinor, service.currency);
  const staffLabel = organization.template.terminology.staffLabel;
  const customerLabel = organization.template.terminology.customerLabel;

  const eligibleStaff = staff.filter(
    (st) =>
      st.serviceIds.includes(service.id) &&
      st.status !== STAFF_AVAILABILITY_STATUS.OFF_DUTY &&
      st.status !== STAFF_AVAILABILITY_STATUS.UNAVAILABLE,
  );

  async function handleConfirmCheckIn() {
    if (!queue) return;
    setErrorMsg(null);
    setJoining(true);

    try {
      if (!auth?.authenticated) {
        await startGuestSession(customerDisplayName.trim() || 'Visitor');
        await refreshAuth();
      }
      if (!attemptKeyRef.current) {
        attemptKeyRef.current = crypto.randomUUID();
      }
      const res = await joinQueue(queue.id, attemptKeyRef.current, {
        customerDisplayName: customerDisplayName.trim() || undefined,
        preferredStaffId: preferredStaffId || undefined,
        intakeData: Object.keys(intakeValues).length > 0 ? intakeValues : undefined,
      });
      attemptKeyRef.current = null;
      await queryClient.invalidateQueries({ queryKey: ['tickets', 'my'] });
      navigate(`/t/${res.ticket.id}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to complete check-in.');
    } finally {
      setJoining(false);
    }
  }

  async function handleBookAppointment() {
    if (!service || !selectedSlotStartsAt) return;
    setErrorMsg(null);
    setJoining(true);
    try {
      if (!auth?.authenticated) {
        await startGuestSession(customerDisplayName.trim() || 'Visitor');
        await refreshAuth();
      }
      const res = await createAppointment({
        serviceId: service.id,
        staffId: preferredStaffId || undefined,
        startsAt: selectedSlotStartsAt,
        customerDisplayName: customerDisplayName.trim() || undefined,
        intakeData: Object.keys(intakeValues).length > 0 ? intakeValues : undefined,
      });
      setBookedApt(res.appointment);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments', 'my'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'service-slots'] }),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to book appointment slot.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link
          to={`/b/${branch.slug}`}
          className="inline-flex items-center gap-1.5 font-medium text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>All services at {branch.name}</span>
        </Link>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowQr((v) => !v)}>
            <QrCode className="h-3.5 w-3.5" />
            <span>{showQr ? 'Hide QR' : 'Service QR'}</span>
          </Button>
          <ConnectionBadge
            connectionState={connectionState}
            lastUpdatedAt={lastUpdatedAt}
            onRefresh={() => void handleSnapshotRecovery()}
          />
        </div>
      </div>

      {showQr && (
        <QrPreviewCard
          title={`Scan to check in for ${service.name}`}
          subtitle={`${organization.name} · ${branch.name}`}
          path={`/b/${branch.slug}/service/${service.slug}`}
        />
      )}

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/business/${organization.slug}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--qf-accent)] hover:underline"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>{organization.name}</span>
                </Link>
                <span className="text-xs text-[var(--qf-text-muted)]">·</span>
                <span className="inline-flex items-center gap-1 text-xs text-[var(--qf-text-muted)]">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{branch.name}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{service.code}</Badge>
                <h1 className="text-2xl font-bold tracking-tight text-[var(--qf-text)]">
                  {service.name}
                </h1>
                {feeLabel && <Badge tone="success">{feeLabel}</Badge>}
              </div>
              {service.description && (
                <p className="text-sm text-[var(--qf-text-muted)]">{service.description}</p>
              )}
            </div>
            <StatusBadge status={queue?.status ?? 'CLOSED'} />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--qf-text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              <span>~{formatDurationSeconds(service.defaultDurationSeconds)} per visit</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3.5 w-3.5" />
              <span>{queue ? `${queue.waitingCount} waiting ahead` : 'Queue closed'}</span>
            </span>
          </div>

          {!branchOpen && (
            <AlertBanner
              tone="warning"
              message={
                branch.temporaryClosureReason ||
                `Location is currently ${branch.operationalStatus.replace(/_/g, ' ').toLowerCase()}.`
              }
            />
          )}

          {service.requiredDocuments.length > 0 && (
            <div className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-3 text-xs">
              <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-[var(--qf-text)]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                <span>Documents &amp; items checklist</span>
              </p>
              <ul className="list-disc space-y-1 pl-4 text-[var(--qf-text-muted)]">
                {service.requiredDocuments.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </div>
          )}

          {service.customerInstructions && (
            <p className="flex items-start gap-2 rounded-lg border border-[var(--qf-border)] px-3 py-2 text-xs text-[var(--qf-text-muted)]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--qf-accent)]" />
              <span>{service.customerInstructions}</span>
            </p>
          )}
        </CardContent>
      </Card>

      {errorMsg && (
        <AlertBanner tone="critical" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--qf-text)]">
              {organization.template.terminology.visitLabel} check-in details
            </h2>
            {service.appointmentsEnabled && (
              <div className="inline-flex rounded-lg border border-[var(--qf-border)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode('walkin');
                    setBookedApt(null);
                  }}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    mode === 'walkin'
                      ? 'bg-[var(--qf-accent)] text-[var(--qf-accent-fg)]'
                      : 'text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]'
                  }`}
                >
                  Walk-in queue
                </button>
                <button
                  type="button"
                  onClick={() => setMode('appointment')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    mode === 'appointment'
                      ? 'bg-[var(--qf-accent)] text-[var(--qf-accent-fg)]'
                      : 'text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]'
                  }`}
                >
                  Book appointment
                </button>
              </div>
            )}
          </div>

          {bookedApt ? (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Appointment confirmed!</span>
                <Badge tone="success">{bookedApt.bookingCode}</Badge>
              </div>
              <p>
                Scheduled for <strong>{formatShortDate(bookedApt.startsAt)}</strong>
                {bookedApt.staffName ? ` with ${bookedApt.staffName}` : ''}.
              </p>
              <Link
                to="/my-tickets"
                className="inline-flex h-8 items-center rounded-lg bg-[var(--qf-accent)] px-3 font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
              >
                Manage in My Tickets &amp; Appointments
              </Link>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="service-guest-name" className="mb-1 block text-xs font-medium">
                  {customerLabel} name (optional)
                </label>
                <input
                  id="service-guest-name"
                  value={customerDisplayName}
                  onChange={(e) => setCustomerDisplayName(e.target.value)}
                  placeholder={`Enter ${customerLabel.toLowerCase()} name`}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>

              {service.allowStaffSelection && eligibleStaff.length > 0 && (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--qf-text)]">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                    <span>Choose {staffLabel.toLowerCase()}</span>
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setPreferredStaffId('')}
                      className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                        preferredStaffId === ''
                          ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)]'
                          : 'border-[var(--qf-border)] bg-[var(--qf-surface)] hover:bg-[var(--qf-surface-subtle)]'
                      }`}
                    >
                      <p className="font-semibold">First available {staffLabel.toLowerCase()}</p>
                      <p className="mt-0.5 text-[var(--qf-text-muted)]">Fastest queue assignment</p>
                    </button>
                    {eligibleStaff.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setPreferredStaffId(st.id)}
                        className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                          preferredStaffId === st.id
                            ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)]'
                            : 'border-[var(--qf-border)] bg-[var(--qf-surface)] hover:bg-[var(--qf-surface-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{st.displayName}</span>
                          <Badge
                            tone={
                              st.status === STAFF_AVAILABILITY_STATUS.AVAILABLE
                                ? 'success'
                                : 'warning'
                            }
                          >
                            {st.status === STAFF_AVAILABILITY_STATUS.AVAILABLE ? 'Ready' : 'Busy'}
                          </Badge>
                        </div>
                        {st.title && (
                          <p className="mt-0.5 text-[var(--qf-text-muted)]">{st.title}</p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <DynamicIntakeInputs
                idPrefix="single-svc-intake"
                fields={service.intakeFields}
                values={intakeValues}
                onChange={(key, nextVal) =>
                  setIntakeValues((prev) => ({
                    ...prev,
                    [key]: nextVal,
                  }))
                }
              />

              {mode === 'appointment' ? (
                <div className="space-y-3 border-t border-[var(--qf-border)] pt-3">
                  <div>
                    <label
                      htmlFor="apt-date"
                      className="mb-1 flex items-center gap-1.5 text-xs font-medium"
                    >
                      <CalendarClock className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                      <span>Select date</span>
                    </label>
                    <input
                      id="apt-date"
                      type="date"
                      min={new Date().toISOString().slice(0, 10)}
                      value={aptDate}
                      onChange={(e) => {
                        setAptDate(e.target.value);
                        setSelectedSlotStartsAt('');
                      }}
                      className="h-9 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[var(--qf-text)]">
                      Available time slots
                    </p>
                    {slotsQuery.isLoading ? (
                      <p className="text-xs text-[var(--qf-text-muted)]">
                        Checking availability...
                      </p>
                    ) : (slotsQuery.data?.slots ?? []).length === 0 ? (
                      <p className="text-xs text-[var(--qf-text-muted)]">
                        No open slots on this date. Try another day or select Walk-in queue.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {(slotsQuery.data?.slots ?? []).map((slot) => (
                          <button
                            key={slot.startsAt}
                            type="button"
                            onClick={() => setSelectedSlotStartsAt(slot.startsAt)}
                            className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                              selectedSlotStartsAt === slot.startsAt
                                ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                                : 'border-[var(--qf-border)] bg-[var(--qf-surface)] hover:bg-[var(--qf-surface-subtle)]'
                            }`}
                          >
                            {slot.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <Button
                    className="w-full"
                    disabled={!selectedSlotStartsAt || !branchOpen || joining}
                    loading={joining}
                    onClick={() => void handleBookAppointment()}
                  >
                    <CalendarClock className="h-4 w-4" />
                    <span>{joining ? 'Booking slot...' : 'Confirm appointment booking'}</span>
                  </Button>
                </div>
              ) : (
                <Button
                  className="w-full"
                  disabled={!isOpen || joining}
                  loading={joining}
                  onClick={() => void handleConfirmCheckIn()}
                >
                  <Ticket className="h-4 w-4" />
                  <span>
                    {joining
                      ? 'Joining queue...'
                      : isOpen
                        ? 'Confirm & take a ticket'
                        : 'Walk-in queue unavailable'}
                  </span>
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
