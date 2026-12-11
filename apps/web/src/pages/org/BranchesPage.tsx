import {
  BRANCH_OPERATIONAL_STATUS,
  type BranchDto,
  type BranchOperationalStatus,
} from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Check, Clock, MapPin, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
  createBranch,
  createBranchHoliday,
  deleteBranchHoliday,
  getBranchHours,
  listBranchHolidays,
  updateBranch,
  updateBranchHours,
} from '../../lib/api-client';
import { slugifyInput } from '../../lib/format';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface HoursDraftDay {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

function operationalStatusTone(
  status: BranchOperationalStatus,
): 'success' | 'warning' | 'critical' | 'neutral' {
  if (status === BRANCH_OPERATIONAL_STATUS.OPEN) return 'success';
  if (status === BRANCH_OPERATIONAL_STATUS.CLOSED) return 'critical';
  if (status === BRANCH_OPERATIONAL_STATUS.PAUSED) return 'warning';
  return 'warning';
}

export function BranchesPage() {
  const queryClient = useQueryClient();
  const {
    activeOrgId,
    branches,
    activeBranch,
    activeBranchId,
    setActiveBranchId,
    canManageOrg,
    refreshWorkspaces,
  } = useWorkspace();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [timezone, setTimezone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  });
  const [address, setAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');

  // Active branch operational status + hours + holidays (branch-scoped draft overrides)
  const [opStatusByBranch, setOpStatusByBranch] = useState<Record<string, BranchOperationalStatus>>(
    {},
  );
  const [closureByBranch, setClosureByBranch] = useState<Record<string, string>>({});
  const [instructionsByBranch, setInstructionsByBranch] = useState<Record<string, string>>({});
  const [hoursByBranch, setHoursByBranch] = useState<Record<string, HoursDraftDay[]>>({});
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [holidayClosed, setHolidayClosed] = useState(true);

  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const hoursQuery = useQuery({
    queryKey: ['branch-hours', activeBranchId],
    queryFn: () => getBranchHours(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });

  const holidaysQuery = useQuery({
    queryKey: ['branch-holidays', activeBranchId],
    queryFn: () => listBranchHolidays(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });

  const baseHours = useMemo(() => {
    const existing = new Map((hoursQuery.data?.hours ?? []).map((h) => [h.dayOfWeek, h]));
    return DAY_NAMES.map((_, idx) => {
      const row = existing.get(idx);
      return {
        dayOfWeek: idx,
        openTime: row?.openTime ?? '09:00',
        closeTime: row?.closeTime ?? (idx === 6 ? '16:00' : '18:00'),
        isClosed: row?.isClosed ?? idx === 0,
      };
    });
  }, [hoursQuery.data?.hours]);

  const opStatus =
    (activeBranchId ? opStatusByBranch[activeBranchId] : undefined) ??
    activeBranch?.operationalStatus ??
    BRANCH_OPERATIONAL_STATUS.OPEN;
  const closureReason =
    (activeBranchId ? closureByBranch[activeBranchId] : undefined) ??
    activeBranch?.temporaryClosureReason ??
    '';
  const instructions =
    (activeBranchId ? instructionsByBranch[activeBranchId] : undefined) ??
    activeBranch?.customerInstructions ??
    '';
  const hoursDraft = (activeBranchId ? hoursByBranch[activeBranchId] : undefined) ?? baseHours;

  const createMutation = useMutation({
    mutationFn: () =>
      createBranch(activeOrgId!, {
        name: name.trim(),
        slug: slug.trim(),
        timezone: timezone.trim() || 'UTC',
        address: address.trim() || undefined,
        contactPhone: branchPhone.trim() || undefined,
      }),
    onSuccess: async (data) => {
      await refreshWorkspaces();
      setActiveBranchId(data.branch.id);
      setName('');
      setSlug('');
      setAddress('');
      setBranchPhone('');
      setSlugTouched(false);
      setFeedback({ tone: 'success', message: `Added branch "${data.branch.name}".` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ branchId, isActive }: { branchId: string; isActive: boolean }) =>
      updateBranch(branchId, { isActive }),
    onSuccess: async (data) => {
      await refreshWorkspaces();
      setFeedback({
        tone: 'success',
        message: `${data.branch.name} is now ${data.branch.isActive ? 'active' : 'inactive'}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const saveOpsMutation = useMutation({
    mutationFn: () =>
      updateBranch(activeBranchId!, {
        operationalStatus: opStatus,
        temporaryClosureReason: closureReason.trim() || null,
        customerInstructions: instructions.trim() || null,
      }),
    onSuccess: async (data) => {
      if (activeBranchId) {
        setOpStatusByBranch((p) => {
          const copy = { ...p };
          delete copy[activeBranchId];
          return copy;
        });
        setClosureByBranch((p) => {
          const copy = { ...p };
          delete copy[activeBranchId];
          return copy;
        });
        setInstructionsByBranch((p) => {
          const copy = { ...p };
          delete copy[activeBranchId];
          return copy;
        });
      }
      await refreshWorkspaces();
      setFeedback({
        tone: 'success',
        message: `Updated operational status for ${data.branch.name} (${data.branch.operationalStatus}).`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const saveHoursMutation = useMutation({
    mutationFn: () =>
      updateBranchHours(
        activeBranchId!,
        hoursDraft.map((d) => ({
          dayOfWeek: d.dayOfWeek,
          isClosed: d.isClosed,
          openTime: d.isClosed ? null : d.openTime || '09:00',
          closeTime: d.isClosed ? null : d.closeTime || '18:00',
        })),
      ),
    onSuccess: async () => {
      if (activeBranchId) {
        setHoursByBranch((p) => {
          const copy = { ...p };
          delete copy[activeBranchId];
          return copy;
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['branch-hours', activeBranchId] });
      setFeedback({
        tone: 'success',
        message: `Saved weekly operating hours for ${activeBranch?.name}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const addHolidayMutation = useMutation({
    mutationFn: () =>
      createBranchHoliday(activeBranchId!, {
        holidayDate,
        name: holidayName.trim(),
        isClosed: holidayClosed,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['branch-holidays', activeBranchId] });
      setHolidayDate('');
      setHolidayName('');
      setFeedback({ tone: 'success', message: 'Added holiday schedule exception.' });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const deleteHolidayMutation = useMutation({
    mutationFn: (holidayId: string) => deleteBranchHoliday(activeBranchId!, holidayId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['branch-holidays', activeBranchId] });
      setFeedback({ tone: 'success', message: 'Removed holiday exception.' });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Management"
        title="Branches & locations"
        description="Manage physical locations, operational availability, weekly hours, and holiday schedules."
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {canManageOrg && activeOrgId && (
        <Card>
          <CardHeader>
            <CardTitle>Add branch</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
            >
              <div>
                <label className="mb-1 block text-xs font-medium">Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (!slugTouched) setSlug(slugifyInput(val));
                  }}
                  placeholder="North Wing Desk"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Public link slug</label>
                <input
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugifyInput(e.target.value));
                  }}
                  placeholder="north-wing"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Timezone</label>
                <input
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Address (optional)</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Building B, Ground Floor"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone (optional)</label>
                <input
                  value={branchPhone}
                  onChange={(e) => setBranchPhone(e.target.value)}
                  placeholder="+91 80 4100 2201"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" loading={createMutation.isPending} className="w-full">
                  <Plus className="h-4 w-4" />
                  <span>Add branch</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable<BranchDto>
        rows={branches}
        getRowKey={(b) => b.id}
        emptyState={
          <EmptyState
            icon={MapPin}
            title="No branches created yet"
            description="Create a branch above to configure services, counters, and public QR links."
          />
        }
        columns={[
          {
            key: 'name',
            header: 'Branch',
            cell: (b) => (
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{b.name}</span>
                  {b.id === activeBranchId && <Badge tone="accent">Selected</Badge>}
                </div>
                <p className="text-xs text-[var(--qf-text-muted)]">
                  {b.address ?? 'No address set'} · {b.timezone}
                </p>
              </div>
            ),
          },
          {
            key: 'links',
            header: 'Customer link',
            cell: (b) => (
              <Link
                to={`/b/${b.slug}`}
                className="font-mono text-xs text-[var(--qf-accent)] hover:underline"
              >
                /b/{b.slug}
              </Link>
            ),
          },
          {
            key: 'operationalStatus',
            header: 'Availability',
            cell: (b) => (
              <Badge tone={operationalStatusTone(b.operationalStatus)}>
                {b.operationalStatus.replace(/_/g, ' ')}
              </Badge>
            ),
          },
          {
            key: 'status',
            header: 'Record',
            cell: (b) => (
              <Badge tone={b.isActive ? 'success' : 'neutral'}>
                {b.isActive ? 'Active' : 'Inactive'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            cell: (b) => (
              <div className="flex justify-end gap-2">
                {b.id !== activeBranchId && (
                  <Button size="sm" variant="outline" onClick={() => setActiveBranchId(b.id)}>
                    <Check className="h-3.5 w-3.5" />
                    <span>Select</span>
                  </Button>
                )}
                {canManageOrg && (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={
                      toggleMutation.isPending && toggleMutation.variables?.branchId === b.id
                    }
                    onClick={() => toggleMutation.mutate({ branchId: b.id, isActive: !b.isActive })}
                  >
                    {b.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {activeBranch && canManageOrg && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Operational status &amp; instructions — {activeBranch.name}</CardTitle>
                <CardDescription>
                  Control whether customers can join live queues or view temporary notices.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Operational status</label>
                <select
                  value={opStatus}
                  onChange={(e) => {
                    const val = e.target.value as BranchOperationalStatus;
                    if (activeBranchId) {
                      setOpStatusByBranch((p) => ({ ...p, [activeBranchId]: val }));
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                >
                  <option value={BRANCH_OPERATIONAL_STATUS.OPEN}>Open for service</option>
                  <option value={BRANCH_OPERATIONAL_STATUS.PAUSED}>Temporarily paused</option>
                  <option value={BRANCH_OPERATIONAL_STATUS.NOT_ACCEPTING_WALK_INS}>
                    Appointments only (walk-ins paused)
                  </option>
                  <option value={BRANCH_OPERATIONAL_STATUS.TEMPORARILY_UNAVAILABLE}>
                    Temporarily unavailable
                  </option>
                  <option value={BRANCH_OPERATIONAL_STATUS.FULLY_BOOKED}>Fully booked</option>
                  <option value={BRANCH_OPERATIONAL_STATUS.CLOSED}>Closed</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Notice / closure reason (shown to customers when restricted)
                </label>
                <input
                  value={closureReason}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (activeBranchId) {
                      setClosureByBranch((p) => ({ ...p, [activeBranchId]: val }));
                    }
                  }}
                  placeholder="e.g., Lunch recess 13:00–14:00 or Holiday break"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Visitor arrival instructions
                </label>
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (activeBranchId) {
                      setInstructionsByBranch((p) => ({ ...p, [activeBranchId]: val }));
                    }
                  }}
                  placeholder="Carry original ID or check in at reception upon arrival"
                  className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-2.5 text-sm"
                />
              </div>
              <Button loading={saveOpsMutation.isPending} onClick={() => saveOpsMutation.mutate()}>
                Save branch availability
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarOff className="h-4 w-4 text-[var(--qf-accent)]" />
                  <span>Holiday exceptions</span>
                </CardTitle>
                <CardDescription>
                  Override weekly hours on public holidays or special dates.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  addHolidayMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-2"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium">Date</label>
                  <input
                    required
                    type="date"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    className="h-9 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs"
                  />
                </div>
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-medium">Reason</label>
                  <input
                    required
                    value={holidayName}
                    onChange={(e) => setHolidayName(e.target.value)}
                    placeholder="Public Holiday"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs"
                  />
                </div>
                <label className="inline-flex h-9 items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={holidayClosed}
                    onChange={(e) => setHolidayClosed(e.target.checked)}
                  />
                  <span>Closed all day</span>
                </label>
                <Button type="submit" size="sm" loading={addHolidayMutation.isPending}>
                  Add
                </Button>
              </form>

              <div className="space-y-1.5">
                {(holidaysQuery.data?.holidays ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--qf-text-muted)]">
                    No holiday exceptions scheduled.
                  </p>
                ) : (
                  (holidaysQuery.data?.holidays ?? []).map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--qf-border)] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold">{h.holidayDate}</span> ·{' '}
                        <span>{h.name}</span>{' '}
                        <Badge tone={h.isClosed ? 'critical' : 'warning'}>
                          {h.isClosed ? 'Closed' : 'Modified'}
                        </Badge>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteHolidayMutation.mutate(h.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[var(--qf-accent)]" />
                  <span>Weekly operating hours</span>
                </CardTitle>
                <CardDescription>
                  Used across public location cards and upcoming appointment slot generation.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {hoursDraft.map((day, idx) => {
                  const patchDay = (patch: Partial<HoursDraftDay>) => {
                    if (!activeBranchId) return;
                    setHoursByBranch((p) => ({
                      ...p,
                      [activeBranchId]: hoursDraft.map((row, rIdx) =>
                        rIdx === idx ? { ...row, ...patch } : row,
                      ),
                    }));
                  };
                  return (
                    <div
                      key={day.dayOfWeek}
                      className="space-y-2 rounded-lg border border-[var(--qf-border)] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{DAY_NAMES[day.dayOfWeek]}</span>
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={!day.isClosed}
                            onChange={(e) => patchDay({ isClosed: !e.target.checked })}
                          />
                          <span>Open</span>
                        </label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          value={day.openTime}
                          disabled={day.isClosed}
                          onChange={(e) => patchDay({ openTime: e.target.value })}
                          className="h-8 w-full rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-1.5 disabled:opacity-45"
                        />
                        <span>–</span>
                        <input
                          type="time"
                          value={day.closeTime}
                          disabled={day.isClosed}
                          onChange={(e) => patchDay({ closeTime: e.target.value })}
                          className="h-8 w-full rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-1.5 disabled:opacity-45"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <Button
                loading={saveHoursMutation.isPending}
                onClick={() => saveHoursMutation.mutate()}
              >
                Save weekly operating hours
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
