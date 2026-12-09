import {
  STAFF_AVAILABILITY_STATUS,
  type StaffAvailabilityStatus,
  type StaffProfileDto,
} from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Plus, UserCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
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
  PageHeader,
} from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import {
  assignStaffCounter,
  createBranchStaff,
  listBranchCounters,
  listBranchServices,
  listBranchStaff,
  updateStaffAvailability,
  updateStaffProfile,
  updateStaffSchedules,
} from '../../lib/api-client';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface ShiftDraftDay {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isWorking: boolean;
}

function buildDefaultShifts(staff: StaffProfileDto): ShiftDraftDay[] {
  const existing = new Map((staff.schedules ?? []).map((s) => [s.dayOfWeek, s]));
  return DAY_NAMES.map((_, idx) => {
    const row = existing.get(idx);
    if (row) {
      return {
        dayOfWeek: idx,
        startTime: row.startTime,
        endTime: row.endTime,
        isWorking: row.isWorking,
      };
    }
    return {
      dayOfWeek: idx,
      startTime: '09:00',
      endTime: idx === 6 ? '16:00' : '18:00',
      isWorking: idx !== 0,
    };
  });
}

function availabilityTone(status: StaffAvailabilityStatus): 'success' | 'warning' | 'neutral' {
  if (status === STAFF_AVAILABILITY_STATUS.AVAILABLE) return 'success';
  if (status === STAFF_AVAILABILITY_STATUS.ON_BREAK) return 'warning';
  return 'neutral';
}

export function StaffPage() {
  const queryClient = useQueryClient();
  const { activeBranch, activeBranchId, activeIndustry, canManageOrg } = useWorkspace();

  const staffSingular = activeIndustry.terminology.staffLabel;
  const staffPlural = activeIndustry.terminology.staffLabelPlural;
  const counterLabel = activeIndustry.terminology.resourceLabel;

  const [displayName, setDisplayName] = useState('');
  const [title, setTitle] = useState('');
  const [bio, setBio] = useState('');
  const [publicVisible, setPublicVisible] = useState(true);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [editingScheduleFor, setEditingScheduleFor] = useState<StaffProfileDto | null>(null);
  const [shiftDraft, setShiftDraft] = useState<ShiftDraftDay[]>([]);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const staffQuery = useQuery({
    queryKey: ['branch-staff', activeBranchId],
    queryFn: () => listBranchStaff(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });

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

  const invalidateStaff = async () => {
    await queryClient.invalidateQueries({ queryKey: ['branch-staff', activeBranchId] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createBranchStaff(activeBranchId!, {
        displayName: displayName.trim(),
        title: title.trim() || undefined,
        bio: bio.trim() || undefined,
        publicVisible,
        serviceIds: selectedServiceIds,
      }),
    onSuccess: async (data) => {
      await invalidateStaff();
      setDisplayName('');
      setTitle('');
      setBio('');
      setSelectedServiceIds([]);
      setFeedback({
        tone: 'success',
        message: `Added ${staffSingular.toLowerCase()} "${data.staff.displayName}".`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const assignCounterMutation = useMutation({
    mutationFn: ({ staffId, counterId }: { staffId: string; counterId: string | null }) =>
      assignStaffCounter(staffId, counterId),
    onSuccess: async (data) => {
      await invalidateStaff();
      setFeedback({
        tone: 'success',
        message: data.staff.assignedCounterId
          ? `Assigned ${data.staff.displayName} to ${data.staff.assignedCounterName ?? counterLabel.toLowerCase()}.`
          : `Unassigned ${data.staff.displayName} from active ${counterLabel.toLowerCase()}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const availabilityMutation = useMutation({
    mutationFn: ({ staffId, status }: { staffId: string; status: StaffAvailabilityStatus }) =>
      updateStaffAvailability(staffId, { status }),
    onSuccess: async (data) => {
      await invalidateStaff();
      setFeedback({
        tone: 'success',
        message: `${data.staff.displayName} marked ${data.staff.status.replace('_', ' ').toLowerCase()}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ staffId, isActive }: { staffId: string; isActive: boolean }) =>
      updateStaffProfile(staffId, { isActive }),
    onSuccess: async (data) => {
      await invalidateStaff();
      setFeedback({
        tone: 'success',
        message: `${data.staff.displayName} is now ${data.staff.isActive ? 'active' : 'inactive'}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const saveSchedulesMutation = useMutation({
    mutationFn: ({ staffId, schedules }: { staffId: string; schedules: ShiftDraftDay[] }) =>
      updateStaffSchedules(staffId, schedules),
    onSuccess: async () => {
      await invalidateStaff();
      const name = editingScheduleFor?.displayName ?? staffSingular;
      setEditingScheduleFor(null);
      setFeedback({ tone: 'success', message: `Saved weekly shift schedule for ${name}.` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const staffList = staffQuery.data?.staff ?? [];
  const services = servicesQuery.data?.services ?? [];
  const counters = countersQuery.data?.counters ?? [];

  const serviceNameById = new Map(services.map((s) => [s.id, s.name]));

  const toggleService = (serviceId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId],
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Management"
        title={staffPlural}
        description={
          activeBranch
            ? `Manage service providers, weekly shifts, availability, and ${counterLabel.toLowerCase()} assignments at ${activeBranch.name}.`
            : `Select a branch to configure ${staffPlural.toLowerCase()}.`
        }
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {canManageOrg && activeBranchId && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Add {staffSingular.toLowerCase()}</CardTitle>
              <CardDescription>
                Suggested roles for {activeIndustry.displayName}:{' '}
                {activeIndustry.suggestedRoles.join(', ')}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Display name</label>
                  <input
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={`e.g., ${activeIndustry.suggestedRoles[0] ?? staffSingular} Name`}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Role / specialty</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={activeIndustry.suggestedRoles[0] ?? 'Specialist'}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Short bio (optional)</label>
                  <input
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Experience or desk specialty"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
              </div>

              {services.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-medium text-[var(--qf-text-muted)]">
                    Eligible services
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {services.map((svc) => (
                      <label
                        key={svc.id}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--qf-border)] px-2.5 py-1.5 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={selectedServiceIds.includes(svc.id)}
                          onChange={() => toggleService(svc.id)}
                        />
                        <span>{svc.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={publicVisible}
                    onChange={(e) => setPublicVisible(e.target.checked)}
                  />
                  <span>
                    Show profile in public service selection when staff selection is enabled
                  </span>
                </label>

                <Button type="submit" loading={createMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  <span>Add {staffSingular.toLowerCase()}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editingScheduleFor && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Weekly schedule — {editingScheduleFor.displayName}</CardTitle>
              <CardDescription>
                Configure working hours for each day of the week at {activeBranch?.name}.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2">
              {shiftDraft.map((day, idx) => (
                <div
                  key={day.dayOfWeek}
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--qf-border)] px-3 py-2 text-xs"
                >
                  <span className="w-10 font-semibold">{DAY_NAMES[day.dayOfWeek]}</span>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={day.isWorking}
                      onChange={(e) =>
                        setShiftDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, isWorking: e.target.checked } : row,
                          ),
                        )
                      }
                    />
                    <span>Working</span>
                  </label>
                  <input
                    type="time"
                    value={day.startTime}
                    disabled={!day.isWorking}
                    onChange={(e) =>
                      setShiftDraft((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx ? { ...row, startTime: e.target.value } : row,
                        ),
                      )
                    }
                    className="h-8 rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 disabled:opacity-50"
                  />
                  <span className="text-[var(--qf-text-muted)]">to</span>
                  <input
                    type="time"
                    value={day.endTime}
                    disabled={!day.isWorking}
                    onChange={(e) =>
                      setShiftDraft((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx ? { ...row, endTime: e.target.value } : row,
                        ),
                      )
                    }
                    className="h-8 rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 disabled:opacity-50"
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                loading={saveSchedulesMutation.isPending}
                onClick={() =>
                  saveSchedulesMutation.mutate({
                    staffId: editingScheduleFor.id,
                    schedules: shiftDraft,
                  })
                }
              >
                Save weekly schedule
              </Button>
              <Button variant="ghost" onClick={() => setEditingScheduleFor(null)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <DataTable<StaffProfileDto>
        rows={staffList}
        getRowKey={(s) => s.id}
        emptyState={
          <EmptyState
            icon={UserCheck}
            title={`No ${staffPlural.toLowerCase()} added yet`}
            description={`Add ${staffPlural.toLowerCase()} above to manage shifts, availability, and ${counterLabel.toLowerCase()} assignments.`}
          />
        }
        columns={[
          {
            key: 'profile',
            header: staffSingular,
            cell: (s) => (
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{s.displayName}</span>
                  {s.publicVisible && <Badge tone="accent">Public</Badge>}
                  {!s.isActive && <Badge tone="neutral">Inactive</Badge>}
                </div>
                <p className="text-xs text-[var(--qf-text-muted)]">
                  {s.title || 'Staff member'}
                  {s.serviceIds.length > 0 &&
                    ` · ${s.serviceIds.map((id) => serviceNameById.get(id) ?? 'Service').join(', ')}`}
                </p>
              </div>
            ),
          },
          {
            key: 'counter',
            header: `Active ${counterLabel}`,
            cell: (s) =>
              canManageOrg ? (
                <select
                  aria-label={`Assign ${counterLabel} for ${s.displayName}`}
                  value={s.assignedCounterId ?? ''}
                  disabled={!s.isActive || assignCounterMutation.isPending}
                  onChange={(e) =>
                    assignCounterMutation.mutate({
                      staffId: s.id,
                      counterId: e.target.value || null,
                    })
                  }
                  className="h-8 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 text-xs"
                >
                  <option value="">Unassigned</option>
                  {counters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs">{s.assignedCounterName ?? 'Unassigned'}</span>
              ),
          },
          {
            key: 'availability',
            header: 'Availability',
            cell: (s) => (
              <div className="flex items-center gap-2">
                <Badge tone={availabilityTone(s.status)}>{s.status.replace('_', ' ')}</Badge>
                {canManageOrg && s.isActive && (
                  <select
                    aria-label={`Availability for ${s.displayName}`}
                    value={s.status}
                    disabled={availabilityMutation.isPending}
                    onChange={(e) =>
                      availabilityMutation.mutate({
                        staffId: s.id,
                        status: e.target.value as StaffAvailabilityStatus,
                      })
                    }
                    className="h-7 rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-1.5 text-xs"
                  >
                    <option value={STAFF_AVAILABILITY_STATUS.AVAILABLE}>Available</option>
                    <option value={STAFF_AVAILABILITY_STATUS.ON_BREAK}>On break</option>
                    <option value={STAFF_AVAILABILITY_STATUS.OFF_DUTY}>Off duty</option>
                  </select>
                )}
              </div>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            cell: (s) =>
              canManageOrg ? (
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingScheduleFor(s);
                      setShiftDraft(buildDefaultShifts(s));
                    }}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>Shifts ({(s.schedules ?? []).filter((d) => d.isWorking).length}d)</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      toggleActiveMutation.mutate({ staffId: s.id, isActive: !s.isActive })
                    }
                  >
                    {s.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              ) : null,
          },
        ]}
      />
    </div>
  );
}
