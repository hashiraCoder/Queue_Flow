import {
  BRANCH_OPERATIONAL_STATUS,
  QUEUE_STATUS,
  STAFF_AVAILABILITY_STATUS,
  type TicketDto,
} from '@queueflow/shared-types';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, RotateCcw, Ticket, UserCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { DynamicIntakeInputs } from '../components/DynamicIntakeInputs';
import { StatusBadge } from '../components/StatusBadge';
import { AlertBanner, Badge, Button, Card, CardContent, EmptyState } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import {
  ApiClientError,
  getPublicBranchDirectory,
  joinQueue,
  startGuestSession,
} from '../lib/api-client';
import { formatDurationSeconds, formatServiceFee } from '../lib/format';

const RESET_SECONDS = 12;

function createKioskIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `kiosk-${crypto.randomUUID()}`;
  }
  return `kiosk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function KioskPage() {
  const { slug = '' } = useParams();
  const { refreshAuth } = useAuth();
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [visitorName, setVisitorName] = useState('');
  const [preferredStaffId, setPreferredStaffId] = useState('');
  const [intakeValues, setIntakeValues] = useState<Record<string, string | boolean>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [issuedTicket, setIssuedTicket] = useState<{
    ticket: TicketDto;
    serviceName: string;
  } | null>(null);
  const [countdown, setCountdown] = useState(RESET_SECONDS);

  const branchQuery = useQuery({
    queryKey: ['public', 'kiosk', slug],
    queryFn: () => getPublicBranchDirectory(slug),
    enabled: Boolean(slug),
    refetchInterval: 20_000,
  });

  const handleReset = useCallback(() => {
    setIssuedTicket(null);
    setSelectedServiceId(null);
    setVisitorName('');
    setPreferredStaffId('');
    setIntakeValues({});
    setSubmitError(null);
    setCountdown(RESET_SECONDS);
  }, []);

  useEffect(() => {
    if (!issuedTicket) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          handleReset();
          return RESET_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [issuedTicket, handleReset]);

  if (branchQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-12 text-center text-sm text-[var(--qf-text-muted)]">
        Loading self check-in kiosk...
      </div>
    );
  }

  if (branchQuery.isError || !branchQuery.data) {
    return (
      <EmptyState
        icon={Ticket}
        title="Kiosk unavailable"
        description="Verify the branch kiosk link or ask front-desk staff for assistance."
      />
    );
  }

  const { branch, organization, services, staff } = branchQuery.data;
  const industry = organization.template;
  const isClosedNow = branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.CLOSED;
  const isPausedNow =
    branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.PAUSED ||
    branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.TEMPORARILY_UNAVAILABLE ||
    branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.NOT_ACCEPTING_WALK_INS;
  const selectedService = services.find((svc) => svc.id === selectedServiceId) ?? null;

  const eligibleStaff = selectedService
    ? staff.filter(
        (member) =>
          member.status !== STAFF_AVAILABILITY_STATUS.OFF_DUTY &&
          (member.serviceIds.length === 0 || member.serviceIds.includes(selectedService.id)),
      )
    : [];

  async function handleCheckIn(queueId: string, serviceName: string) {
    setSubmitError(null);
    setSubmitting(true);
    try {
      await startGuestSession(visitorName.trim() || 'Kiosk Visitor');
      await refreshAuth();

      const cleanedIntake: Record<string, string | boolean> = {};
      if (selectedService) {
        for (const field of selectedService.intakeFields) {
          if (!field.isActive) continue;
          const raw = intakeValues[field.key];
          if (raw !== undefined && raw !== '') {
            cleanedIntake[field.key] = raw;
          }
        }
      }

      const idempotencyKey = createKioskIdempotencyKey();

      const { ticket } = await joinQueue(queueId, idempotencyKey, {
        visitType: 'KIOSK',
        preferredStaffId: preferredStaffId || undefined,
        intakeData: Object.keys(cleanedIntake).length > 0 ? cleanedIntake : undefined,
      });

      setCountdown(RESET_SECONDS);
      setIssuedTicket({ ticket, serviceName });
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError ? err.message : 'Unable to complete kiosk check-in.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (issuedTicket) {
    const trackerUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/t/${issuedTicket.ticket.id}`
        : `/t/${issuedTicket.ticket.id}`;

    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <Card className="border-2 border-emerald-500/40 shadow-lg">
          <CardContent className="space-y-6 p-8 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                You are checked in
              </p>
              <h1 className="mt-1 text-2xl font-bold text-[var(--qf-text)]">
                {issuedTicket.serviceName}
              </h1>
              <p className="mt-1 text-sm text-[var(--qf-text-muted)]">
                {organization.name} · {branch.name}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-6">
              <p className="text-xs font-medium uppercase tracking-wider text-[var(--qf-text-muted)]">
                Your token number
              </p>
              <p
                data-testid="kiosk-token"
                className="mt-2 font-mono text-6xl font-bold tracking-tight text-[var(--qf-accent)] tabular-nums"
              >
                {issuedTicket.ticket.displayToken}
              </p>
              <p className="mt-2 text-xs text-[var(--qf-text-muted)]">
                Watch the lobby display screen for your number and assigned counter.
              </p>
            </div>

            <div className="flex flex-col items-center gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <QRCodeSVG value={trackerUrl} size={140} level="M" includeMargin={false} />
              </div>
              <p className="max-w-sm text-xs text-[var(--qf-text-muted)]">
                Optional: scan this QR code with your phone to track live updates away from the
                lobby.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button size="lg" onClick={handleReset}>
                <RotateCcw className="h-4 w-4" />
                <span>Done · Next visitor ({countdown}s)</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">{industry.displayName}</Badge>
            <StatusBadge status={branch.operationalStatus} />
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {organization.name} — {branch.name}
          </h1>
          <p className="mt-1 text-sm text-[var(--qf-text-muted)]">
            Tap a service below to take a digital walk-in number.
          </p>
        </div>
        {selectedService && (
          <Button variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Change service</span>
          </Button>
        )}
      </div>

      {(isClosedNow || isPausedNow) && (
        <AlertBanner
          tone={isClosedNow ? 'critical' : 'warning'}
          message={
            isClosedNow
              ? 'This location is closed right now. Walk-in check-in is temporarily unavailable.'
              : 'Walk-in queues are paused at this location right now. Please ask front-desk staff for help.'
          }
        />
      )}

      {submitError && (
        <AlertBanner tone="critical" message={submitError} onDismiss={() => setSubmitError(null)} />
      )}

      {selectedService ? (
        <Card>
          <CardContent className="space-y-5 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--qf-border)] pb-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[var(--qf-accent)]">
                  Selected {industry.terminology.visitLabel.toLowerCase()}
                </p>
                <h2 className="mt-1 text-xl font-bold text-[var(--qf-text)]">
                  {selectedService.name}
                </h2>
                {selectedService.description && (
                  <p className="mt-1 text-sm text-[var(--qf-text-muted)]">
                    {selectedService.description}
                  </p>
                )}
              </div>
              {selectedService.openQueue && (
                <Badge tone="neutral">{selectedService.openQueue.waitingCount} waiting ahead</Badge>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="kiosk-visitor-name" className="mb-1.5 block text-xs font-medium">
                  Your name (shown quietly on receipt, never public TV)
                </label>
                <input
                  id="kiosk-visitor-name"
                  type="text"
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder="Optional · e.g. Alex"
                  className="h-11 w-full rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>

              {eligibleStaff.length > 0 && (
                <div>
                  <label htmlFor="kiosk-staff" className="mb-1.5 block text-xs font-medium">
                    Preferred {industry.terminology.staffLabel.toLowerCase()} (optional)
                  </label>
                  <select
                    id="kiosk-staff"
                    value={preferredStaffId}
                    onChange={(e) => setPreferredStaffId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  >
                    <option value="">
                      First available {industry.terminology.staffLabel.toLowerCase()}
                    </option>
                    {eligibleStaff.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.displayName}
                        {member.title ? ` (${member.title})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {selectedService.intakeFields.some((f) => f.isActive) && (
              <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-4">
                <p className="mb-2 text-xs font-semibold text-[var(--qf-text)]">
                  Required check-in details
                </p>
                <DynamicIntakeInputs
                  idPrefix="kiosk-intake"
                  fields={selectedService.intakeFields}
                  values={intakeValues}
                  onChange={(key, value) => setIntakeValues((prev) => ({ ...prev, [key]: value }))}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <Button variant="outline" size="lg" onClick={handleReset} disabled={submitting}>
                Back
              </Button>
              <Button
                size="lg"
                loading={submitting}
                disabled={
                  !selectedService.openQueue ||
                  selectedService.openQueue.status !== QUEUE_STATUS.OPEN ||
                  isClosedNow ||
                  isPausedNow
                }
                onClick={() =>
                  selectedService.openQueue &&
                  void handleCheckIn(selectedService.openQueue.id, selectedService.name)
                }
              >
                <Ticket className="h-4 w-4" />
                <span>Get my ticket number</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : services.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No services configured"
          description="No active walk-in services are configured for this kiosk yet."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => {
            const canJoin =
              !isClosedNow && !isPausedNow && service.openQueue?.status === QUEUE_STATUS.OPEN;
            const feeLabel = formatServiceFee(service.priceMinor, service.currency);
            return (
              <button
                key={service.id}
                type="button"
                disabled={!canJoin}
                onClick={() => {
                  setSelectedServiceId(service.id);
                  setIntakeValues({});
                  setPreferredStaffId('');
                  setSubmitError(null);
                }}
                className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border-2 border-[var(--qf-border)] bg-[var(--qf-surface)] p-5 text-left transition-all hover:border-[var(--qf-accent)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-bold text-[var(--qf-text)]">{service.name}</h2>
                    {feeLabel && <Badge tone="neutral">{feeLabel}</Badge>}
                  </div>
                  {service.description && (
                    <p className="line-clamp-2 text-xs text-[var(--qf-text-muted)]">
                      {service.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--qf-border)] pt-3 text-xs text-[var(--qf-text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    <span>~{formatDurationSeconds(service.defaultDurationSeconds)}</span>
                  </span>
                  {service.openQueue ? (
                    <Badge
                      tone={service.openQueue.status === QUEUE_STATUS.OPEN ? 'success' : 'warning'}
                    >
                      {service.openQueue.status === QUEUE_STATUS.OPEN
                        ? `${service.openQueue.waitingCount} waiting`
                        : service.openQueue.status}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">No live queue</Badge>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {staff.length > 0 && !selectedService && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--qf-text-muted)]">
          <UserCheck className="h-3.5 w-3.5" />
          <span>
            {staff.filter((s) => s.status === STAFF_AVAILABILITY_STATUS.AVAILABLE).length}{' '}
            {industry.terminology.staffLabelPlural.toLowerCase()} available today
          </span>
        </div>
      )}
    </div>
  );
}
