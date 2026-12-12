import { APPOINTMENT_STATUS } from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, CheckCircle2, Ticket, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  PageHeader,
} from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import {
  ApiClientError,
  cancelAppointment,
  checkInAppointment,
  listMyAppointments,
  listMyTickets,
} from '../lib/api-client';
import { formatEtaMinutes, formatShortDate } from '../lib/format';

export function MyTicketsPage() {
  const { auth } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['tickets', 'my'],
    queryFn: listMyTickets,
    enabled: Boolean(auth?.authenticated),
  });
  const appointmentsQuery = useQuery({
    queryKey: ['appointments', 'my'],
    queryFn: listMyAppointments,
    enabled: Boolean(auth?.authenticated),
  });

  const checkInMutation = useMutation({
    mutationFn: (appointmentId: string) => checkInAppointment(appointmentId),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments', 'my'] }),
        queryClient.invalidateQueries({ queryKey: ['tickets', 'my'] }),
      ]);
      navigate(`/t/${res.ticketId}`);
    },
    onError: (err) =>
      setFeedback({
        tone: 'critical',
        message: err instanceof ApiClientError ? err.message : 'Unable to check in yet.',
      }),
  });

  const cancelAptMutation = useMutation({
    mutationFn: (appointmentId: string) => cancelAppointment(appointmentId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['appointments', 'my'] });
      setFeedback({ tone: 'success', message: 'Appointment cancelled.' });
    },
    onError: (err) =>
      setFeedback({
        tone: 'critical',
        message: err instanceof ApiClientError ? err.message : 'Unable to cancel appointment.',
      }),
  });

  const tickets = ticketsQuery.data?.tickets ?? [];
  const appointments = appointmentsQuery.data?.appointments ?? [];
  const active = tickets.filter((t) => ['WAITING', 'CALLED', 'SERVING'].includes(t.status));
  const history = tickets.filter((t) => !['WAITING', 'CALLED', 'SERVING'].includes(t.status));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="My passes"
        title="Your tickets & appointments"
        description="Track live queue turns, check in for scheduled visits, or review recent history."
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {!auth?.authenticated || (tickets.length === 0 && appointments.length === 0) ? (
        <EmptyState
          icon={Ticket}
          title="No tickets or appointments yet"
          description="Join a queue or reserve an appointment slot at any open service location."
          action={
            <Link
              to="/directory"
              className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
            >
              Browse service locations
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {appointments.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--qf-text)]">
                <CalendarClock className="h-4 w-4 text-[var(--qf-accent)]" />
                <span>Scheduled appointments</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {appointments.map((apt) => (
                  <Card key={apt.id}>
                    <CardContent className="space-y-3 pt-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge tone="accent">{apt.bookingCode}</Badge>
                            <Badge
                              tone={
                                apt.status === APPOINTMENT_STATUS.BOOKED
                                  ? 'info'
                                  : apt.status === APPOINTMENT_STATUS.CHECKED_IN ||
                                      apt.status === APPOINTMENT_STATUS.COMPLETED
                                    ? 'success'
                                    : 'neutral'
                              }
                            >
                              {apt.status.replace(/_/g, ' ')}
                            </Badge>
                          </div>
                          <p className="mt-1.5 text-sm font-semibold">{apt.serviceName}</p>
                          <p className="text-xs text-[var(--qf-text-muted)]">
                            {apt.organizationName} · {apt.branchName}
                          </p>
                          <p className="mt-1 text-xs font-medium text-[var(--qf-text)]">
                            {formatShortDate(apt.startsAt)}
                            {apt.staffName ? ` · ${apt.staffName}` : ''}
                          </p>
                        </div>
                      </div>

                      {apt.status === APPOINTMENT_STATUS.BOOKED && (
                        <div className="flex flex-wrap gap-2 border-t border-[var(--qf-border)] pt-3">
                          <Button
                            size="sm"
                            loading={checkInMutation.isPending}
                            onClick={() => checkInMutation.mutate(apt.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Check in now</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            loading={cancelAptMutation.isPending}
                            onClick={() => cancelAptMutation.mutate(apt.id)}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </Button>
                        </div>
                      )}

                      {apt.ticketId && (
                        <Link
                          to={`/t/${apt.ticketId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--qf-accent)] hover:underline"
                        >
                          <span>Open live queue ticket</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {active.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--qf-text)]">Active now</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {active.map((t) => (
                  <Link key={t.id} to={`/t/${t.id}`}>
                    <Card className="transition-colors hover:border-[var(--qf-accent)]">
                      <CardContent className="flex items-center justify-between gap-3 pt-5">
                        <div>
                          <p className="font-mono text-2xl font-bold text-[var(--qf-accent)]">
                            {t.displayToken}
                          </p>
                          {(t.serviceName || t.branchName) && (
                            <p className="mt-0.5 text-xs font-medium text-[var(--qf-text)]">
                              {t.serviceName ?? 'Service'}
                              {t.branchName ? ` · ${t.branchName}` : ''}
                            </p>
                          )}
                          <p className="mt-0.5 text-xs text-[var(--qf-text-muted)]">
                            {t.counterName
                              ? `Station: ${t.counterName}`
                              : `${t.peopleAhead} ahead · ${formatEtaMinutes(t.estimatedWaitSeconds)}`}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <StatusBadge status={t.status} />
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--qf-accent)]">
                            <span>Open pass</span>
                            <ArrowRight className="h-3 w-3" />
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {history.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--qf-text)]">Recent history</h2>
              <div className="space-y-2">
                {history.map((t) => (
                  <Link
                    key={t.id}
                    to={`/t/${t.id}`}
                    className="flex items-center justify-between rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] px-4 py-3 text-sm transition-colors hover:bg-[var(--qf-surface-subtle)]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold">{t.displayToken}</span>
                      <span className="text-xs text-[var(--qf-text-muted)]">
                        {formatShortDate(t.joinedAt)}
                      </span>
                    </div>
                    <StatusBadge status={t.status} />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
