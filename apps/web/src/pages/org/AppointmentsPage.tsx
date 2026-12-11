import { APPOINTMENT_STATUS, type AppointmentDto } from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CheckCircle2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner, Badge, Button, DataTable, EmptyState, PageHeader } from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import {
  cancelAppointment,
  checkInAppointment,
  listBranchAppointments,
} from '../../lib/api-client';
import { formatShortDate } from '../../lib/format';

export function AppointmentsPage() {
  const queryClient = useQueryClient();
  const { activeBranch, activeBranchId, activeIndustry } = useWorkspace();
  const [dateFilter, setDateFilter] = useState('');
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const appointmentsQuery = useQuery({
    queryKey: ['branch-appointments', activeBranchId, dateFilter],
    queryFn: () => listBranchAppointments(activeBranchId!, dateFilter || undefined),
    enabled: Boolean(activeBranchId),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['branch-appointments', activeBranchId] });
  };

  const checkInMutation = useMutation({
    mutationFn: (id: string) => checkInAppointment(id),
    onSuccess: async (res) => {
      await invalidate();
      setFeedback({
        tone: 'success',
        message: `Checked in ${res.appointment.bookingCode} → ticket ${res.displayToken} in live queue.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelAppointment(id, { reason: 'Cancelled by branch desk' }),
    onSuccess: async (res) => {
      await invalidate();
      setFeedback({
        tone: 'success',
        message: `Cancelled appointment ${res.appointment.bookingCode}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const appointments = appointmentsQuery.data?.appointments ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          eyebrow="Operations"
          title="Appointments"
          description={
            activeBranch
              ? `Upcoming reservations and walk-in queue check-ins at ${activeBranch.name}.`
              : 'Select a branch to manage appointments.'
          }
        />
        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Filter appointments by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="h-9 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
          />
          {dateFilter && (
            <Button size="sm" variant="ghost" onClick={() => setDateFilter('')}>
              All dates
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <DataTable<AppointmentDto>
        rows={appointments}
        getRowKey={(a) => a.id}
        emptyState={
          <EmptyState
            icon={CalendarCheck}
            title="No appointments scheduled"
            description="When visitors book a time slot from your service pages, bookings will appear here."
          />
        }
        columns={[
          {
            key: 'time',
            header: 'Booking / Time',
            cell: (a) => (
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--qf-accent)]">
                    {a.bookingCode}
                  </span>
                  <span className="text-xs font-medium">{formatShortDate(a.startsAt)}</span>
                </div>
                <p className="text-xs text-[var(--qf-text-muted)]">
                  {a.customerDisplayName || activeIndustry.terminology.customerLabel}
                </p>
              </div>
            ),
          },
          {
            key: 'service',
            header: 'Service & Specialist',
            cell: (a) => (
              <div className="text-xs">
                <p className="font-medium">{a.serviceName}</p>
                <p className="text-[var(--qf-text-muted)]">
                  {a.staffName || `Any ${activeIndustry.terminology.staffLabel.toLowerCase()}`}
                </p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            cell: (a) => (
              <Badge
                tone={
                  a.status === APPOINTMENT_STATUS.BOOKED
                    ? 'info'
                    : a.status === APPOINTMENT_STATUS.CHECKED_IN ||
                        a.status === APPOINTMENT_STATUS.COMPLETED
                      ? 'success'
                      : 'neutral'
                }
              >
                {a.status.replace(/_/g, ' ')}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            cell: (a) => (
              <div className="flex justify-end gap-1.5">
                {a.status === APPOINTMENT_STATUS.BOOKED && (
                  <>
                    <Button
                      size="sm"
                      disabled={
                        (checkInMutation.isPending && checkInMutation.variables === a.id) ||
                        (cancelMutation.isPending && cancelMutation.variables === a.id)
                      }
                      loading={checkInMutation.isPending && checkInMutation.variables === a.id}
                      onClick={() => checkInMutation.mutate(a.id)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Check in</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={
                        (checkInMutation.isPending && checkInMutation.variables === a.id) ||
                        (cancelMutation.isPending && cancelMutation.variables === a.id)
                      }
                      loading={cancelMutation.isPending && cancelMutation.variables === a.id}
                      onClick={() => cancelMutation.mutate(a.id)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
                {a.ticketId && (
                  <Link
                    to={`/t/${a.ticketId}`}
                    className="inline-flex h-8 items-center rounded-lg border border-[var(--qf-border)] px-2.5 text-xs font-medium hover:bg-[var(--qf-surface-subtle)]"
                  >
                    Ticket
                  </Link>
                )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
