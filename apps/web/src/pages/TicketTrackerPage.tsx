import { TICKET_STATUS } from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Building2,
  Clock,
  History,
  MapPin,
  RotateCcw,
  Star,
  Ticket,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { StatusBadge } from '../components/StatusBadge';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
} from '../components/ui';
import { useRealtimeSubscription } from '../hooks/useRealtimeSubscription';
import {
  ApiClientError,
  cancelTicket,
  getTicketEvents,
  getTicketSnapshot,
  getVapidPublicKey,
  rejoinTicket,
  submitTicketFeedback,
  subscribePushNotifications,
} from '../lib/api-client';
import { playNotificationChime, triggerBrowserTurnNotification } from '../lib/audio';
import { formatEtaMinutes, formatShortDate } from '../lib/format';

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins <= 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function TicketTrackerPage() {
  const { ticketId = '' } = useParams();
  const queryClient = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [ratingValue, setRatingValue] = useState<number>(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const lastAlertSignatureRef = useRef<string>('');

  const ticketQuery = useQuery({
    queryKey: ['ticket', ticketId],
    queryFn: () => getTicketSnapshot(ticketId),
    enabled: Boolean(ticketId),
  });
  const eventsQuery = useQuery({
    queryKey: ['ticket-events', ticketId],
    queryFn: () => getTicketEvents(ticketId),
    enabled: Boolean(ticketId),
  });

  const ticket = ticketQuery.data?.ticket;

  useEffect(() => {
    if (!ticket) return;
    const sig = `${ticket.status}:${ticket.recallCount}`;
    if (
      alertsEnabled &&
      (ticket.status === TICKET_STATUS.CALLED || ticket.status === TICKET_STATUS.SERVING) &&
      sig !== lastAlertSignatureRef.current
    ) {
      lastAlertSignatureRef.current = sig;
      playNotificationChime();
      void triggerBrowserTurnNotification(
        `Ticket ${ticket.displayToken} — ${ticket.status === TICKET_STATUS.CALLED ? "It's your turn" : 'Service started'}`,
        ticket.counterName
          ? `Proceed to ${ticket.counterName}`
          : 'Please check your ticket status in QueueFlow.',
      );
    } else if (!alertsEnabled) {
      lastAlertSignatureRef.current = sig;
    }
  }, [ticket, alertsEnabled]);

  useEffect(() => {
    if (
      !ticket ||
      (ticket.status !== TICKET_STATUS.WAITING && ticket.status !== TICKET_STATUS.CALLED)
    ) {
      return;
    }
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticket]);

  const handleSnapshotRecovery = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['ticket', ticketId] }),
      queryClient.invalidateQueries({ queryKey: ['ticket-events', ticketId] }),
      queryClient.invalidateQueries({ queryKey: ['tickets', 'my'] }),
    ]);
  }, [queryClient, ticketId]);

  const rooms = ticket ? [`ticket:${ticket.id}`, `queue:${ticket.queueId}`] : [];
  const { connectionState, lastUpdatedAt } = useRealtimeSubscription({
    rooms,
    enabled: Boolean(ticket),
    onEvent: () => void handleSnapshotRecovery(),
    onSnapshotRecovery: handleSnapshotRecovery,
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelTicket(ticketId, ticket?.version),
    onSuccess: async () => {
      setActionError(null);
      setConfirmCancel(false);
      await handleSnapshotRecovery();
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to cancel ticket');
    },
  });

  const rejoinMutation = useMutation({
    mutationFn: () => rejoinTicket(ticketId, ticket?.version),
    onSuccess: async () => {
      setActionError(null);
      await handleSnapshotRecovery();
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to rejoin queue');
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: () =>
      submitTicketFeedback(ticketId, {
        rating: ratingValue,
        comment: feedbackComment.trim() || undefined,
      }),
    onSuccess: async () => {
      setActionError(null);
      await handleSnapshotRecovery();
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to submit feedback');
    },
  });

  async function enableTurnAlerts() {
    const next = !alertsEnabled;
    setAlertsEnabled(next);
    if (!next) return;

    playNotificationChime();
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'default'
    ) {
      await window.Notification.requestPermission().catch(() => undefined);
    }

    try {
      const vapid = await getVapidPublicKey();
      if (
        vapid.enabled &&
        vapid.publicKey &&
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        'PushManager' in window
      ) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapid.publicKey,
        });
        const raw = sub.toJSON();
        if (raw.endpoint && raw.keys?.p256dh && raw.keys?.auth) {
          await subscribePushNotifications({
            endpoint: raw.endpoint,
            keys: { p256dh: raw.keys.p256dh, auth: raw.keys.auth },
            ticketId,
          });
        }
      }
    } catch {
      // VAPID / push manager optional; chime & in-tab browser notifications remain active
    }
  }

  if (ticketQuery.isLoading) {
    return (
      <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
        Loading your digital ticket...
      </div>
    );
  }

  if (ticketQuery.isError || !ticket) {
    return (
      <EmptyState
        icon={Ticket}
        title="Ticket not found"
        description="This ticket link may have expired or belongs to another visitor session."
        action={
          <Link
            to="/"
            className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
          >
            Find a location
          </Link>
        }
      />
    );
  }

  const etaRemainingSec = ticket.estimatedServiceAt
    ? Math.max(0, Math.round((new Date(ticket.estimatedServiceAt).getTime() - nowMs) / 1000))
    : null;
  const noShowRemainingSec = ticket.noShowDeadlineAt
    ? Math.max(0, Math.round((new Date(ticket.noShowDeadlineAt).getTime() - nowMs) / 1000))
    : null;

  const canCancel =
    ticket.status === TICKET_STATUS.WAITING || ticket.status === TICKET_STATUS.CALLED;
  const canRejoin = ticket.status === TICKET_STATUS.NO_SHOW;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ConnectionBadge
          connectionState={connectionState}
          lastUpdatedAt={lastUpdatedAt}
          onRefresh={() => void handleSnapshotRecovery()}
        />
        {(ticket.status === TICKET_STATUS.WAITING || ticket.status === TICKET_STATUS.CALLED) && (
          <Button
            variant={alertsEnabled ? 'primary' : 'outline'}
            size="sm"
            onClick={() => void enableTurnAlerts()}
          >
            {alertsEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>{alertsEnabled ? 'Turn alerts on' : 'Alert when called'}</span>
          </Button>
        )}
      </div>

      {actionError && (
        <AlertBanner tone="critical" message={actionError} onDismiss={() => setActionError(null)} />
      )}

      {/* Primary Token Pass */}
      <Card>
        <CardContent className="space-y-5 pt-6">
          {(ticket.organizationName || ticket.serviceName) && (
            <div className="space-y-1 border-b border-[var(--qf-border)] pb-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--qf-text-muted)]">
                {ticket.organizationName && (
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--qf-text)]">
                    <Building2 className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                    <span>{ticket.organizationName}</span>
                  </span>
                )}
                {ticket.branchName && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{ticket.branchName}</span>
                  </span>
                )}
                <Badge tone="neutral">{ticket.visitType.replace(/_/g, ' ')}</Badge>
              </div>
              {ticket.serviceName && (
                <p className="text-sm font-semibold text-[var(--qf-text)]">{ticket.serviceName}</p>
              )}
              {ticket.customerDisplayName && (
                <p className="text-xs text-[var(--qf-text-muted)]">
                  Visitor: {ticket.customerDisplayName}
                </p>
              )}
            </div>
          )}

          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[var(--qf-text-muted)]">Your ticket number</p>
              <p
                data-testid="ticket-token"
                className="mt-1 font-mono text-5xl font-bold tracking-tight text-[var(--qf-accent)] tabular-nums"
              >
                {ticket.displayToken}
              </p>
            </div>
            <StatusBadge status={ticket.status} className="text-xs" />
          </div>

          {ticket.status === TICKET_STATUS.CALLED && (
            <div className="flex items-start gap-3 rounded-xl border border-[#B95C3D]/35 bg-[#B95C3D]/12 p-4 text-[#6F2E19] dark:border-[#D87A5A]/35 dark:bg-[#D87A5A]/15 dark:text-[#F5C5B4]">
              <BellRing className="mt-0.5 h-5 w-5 shrink-0 animate-pulse" />
              <div>
                <p className="font-semibold">
                  {ticket.recallCount > 0 ? 'Final call — ' : "It's your turn! "}
                  Proceed to {ticket.counterName ?? 'your assigned station'}
                </p>
                {ticket.assignedStaffName && (
                  <p className="mt-0.5 text-xs">Serving specialist: {ticket.assignedStaffName}</p>
                )}
                {noShowRemainingSec !== null && (
                  <p className="mt-1 text-xs opacity-90 tabular-nums">
                    Check in within {formatCountdown(noShowRemainingSec)} to hold your spot.
                  </p>
                )}
              </div>
            </div>
          )}

          {ticket.status === TICKET_STATUS.SERVING && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
              Currently being served at {ticket.counterName ?? 'Station'}
              {ticket.assignedStaffName ? ` by ${ticket.assignedStaffName}` : ''}.
            </div>
          )}

          {ticket.status === TICKET_STATUS.WAITING && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-3.5">
                  <p className="flex items-center gap-1.5 text-xs text-[var(--qf-text-muted)]">
                    <Users className="h-3.5 w-3.5" />
                    <span>Ahead of you</span>
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{ticket.peopleAhead}</p>
                </div>
                <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-3.5">
                  <p className="flex items-center gap-1.5 text-xs text-[var(--qf-text-muted)]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Estimated wait</span>
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {etaRemainingSec !== null
                      ? formatCountdown(etaRemainingSec)
                      : formatEtaMinutes(ticket.estimatedWaitSeconds)}
                  </p>
                  {ticket.etaConfidence && (
                    <p className="mt-1 text-[11px] text-[var(--qf-text-muted)]">
                      {ticket.etaConfidence === 'HIGH'
                        ? 'Live desk pace'
                        : ticket.etaConfidence === 'LOW'
                          ? 'Estimated from baseline'
                          : 'Waiting for active desk'}
                    </p>
                  )}
                </div>
              </div>

              {(ticket.preferredStaffName || ticket.assignedStaffName) && (
                <div className="flex items-center gap-2 rounded-lg border border-[var(--qf-border)] px-3 py-2 text-xs text-[var(--qf-text-muted)]">
                  <UserCheck className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                  <span>
                    Preferred specialist:{' '}
                    <strong className="text-[var(--qf-text)]">
                      {ticket.assignedStaffName || ticket.preferredStaffName}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {ticket.intakeData && Object.keys(ticket.intakeData).length > 0 && (
            <div className="rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-3 text-xs">
              <p className="mb-1.5 font-semibold text-[var(--qf-text)]">Submitted check-in info</p>
              <dl className="grid gap-1 sm:grid-cols-2">
                {Object.entries(ticket.intakeData).map(([key, value]) => (
                  <div key={key} className="flex justify-between gap-2 sm:block">
                    <dt className="text-[var(--qf-text-muted)]">{key}</dt>
                    <dd className="font-medium text-[var(--qf-text)]">
                      {typeof value === 'boolean' ? (value ? 'Confirmed' : 'No') : String(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {(canCancel || canRejoin) && (
            <div className="flex flex-wrap gap-2 border-t border-[var(--qf-border)] pt-4">
              {canRejoin && (
                <Button
                  loading={rejoinMutation.isPending}
                  onClick={() => rejoinMutation.mutate()}
                  className="flex-1"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Rejoin queue</span>
                </Button>
              )}
              {canCancel && (
                <Button
                  variant="outline"
                  onClick={() => setConfirmCancel(true)}
                  className="flex-1 text-red-600 hover:text-red-700 dark:text-red-400"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Leave queue</span>
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Post-Visit Feedback */}
      {ticket.status === TICKET_STATUS.COMPLETED && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-500" />
              <span>Rate your visit</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {ticket.feedbackRating ? (
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`h-4 w-4 ${
                        star <= ticket.feedbackRating!
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--qf-border)]'
                      }`}
                    />
                  ))}
                  <span className="ml-2 font-semibold">{ticket.feedbackRating} / 5</span>
                </div>
                {ticket.feedbackComment && (
                  <p className="text-xs text-[var(--qf-text-muted)]">{ticket.feedbackComment}</p>
                )}
                <p className="text-[11px] text-[var(--qf-text-muted)]">
                  Thank you — your rating helps improve service wait times.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-1.5" role="group" aria-label="Visit rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                      onClick={() => setRatingValue(star)}
                      className="rounded-md p-1 transition-transform hover:scale-110"
                    >
                      <Star
                        className={`h-6 w-6 ${
                          star <= ratingValue
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[var(--qf-border)]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  maxLength={500}
                  placeholder="Optional comment about your experience..."
                  className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-2.5 text-xs"
                />
                <Button
                  size="sm"
                  loading={feedbackMutation.isPending}
                  onClick={() => feedbackMutation.mutate()}
                >
                  Submit rating
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Ticket Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--qf-text-muted)]" />
            <span>Ticket timeline</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {(eventsQuery.data?.events ?? []).length === 0 ? (
            <p className="text-xs text-[var(--qf-text-muted)]">No updates recorded yet.</p>
          ) : (
            <ol className="space-y-3 border-l-2 border-[var(--qf-border)] pl-4">
              {(eventsQuery.data?.events ?? []).map((ev) => (
                <li key={ev.id} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--qf-surface)] bg-[var(--qf-accent)]" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--qf-text)]">
                      {ev.toStatus.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[var(--qf-text-muted)] tabular-nums">
                      {formatShortDate(ev.createdAt)}
                    </span>
                  </div>
                  {ev.reason && <p className="mt-0.5 text-[var(--qf-text-muted)]">{ev.reason}</p>}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmCancel}
        title="Leave this queue?"
        description={`Your ticket ${ticket.displayToken} will be cancelled and your spot released.`}
        confirmLabel="Yes, cancel ticket"
        cancelLabel="Keep my spot"
        loading={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate()}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
}
