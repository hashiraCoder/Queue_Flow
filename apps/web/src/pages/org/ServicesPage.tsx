import { INTAKE_FIELD_TYPES, type IntakeFieldType, type ServiceDto } from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Layers, Plus, Sparkles, Trash2 } from 'lucide-react';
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
  applyStarterServices,
  createBranchService,
  listBranchQueues,
  listBranchServices,
  replaceServiceIntakeFields,
  updateService,
  type IntakeFieldUpsertInput,
} from '../../lib/api-client';
import { ensureServiceQueueOpen, findBestServiceQueue } from '../../lib/queue-helpers';
import { formatDurationSeconds } from '../../lib/format';

function formatPriceMinor(priceMinor: number | null, currency: string): string {
  if (priceMinor === null || priceMinor === undefined) return 'Free / Informational';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(priceMinor / 100);
  } catch {
    return `${currency} ${(priceMinor / 100).toFixed(2)}`;
  }
}

export function ServicesPage() {
  const queryClient = useQueryClient();
  const { activeBranch, activeBranchId, activeIndustry, canManageOrg } = useWorkspace();

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(8);
  const [noShowGraceSeconds, setNoShowGraceSeconds] = useState(180);
  const [priceMajor, setPriceMajor] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [requiredDocsText, setRequiredDocsText] = useState('');
  const [customerInstructions, setCustomerInstructions] = useState('');
  const [allowRejoin, setAllowRejoin] = useState(true);
  const [onePerCustomer, setOnePerCustomer] = useState(true);
  const [walkInEnabled, setWalkInEnabled] = useState(true);
  const [appointmentsEnabled, setAppointmentsEnabled] = useState(false);
  const [allowStaffSelection, setAllowStaffSelection] = useState(false);

  const [editingIntakeService, setEditingIntakeService] = useState<ServiceDto | null>(null);
  const [intakeDraft, setIntakeDraft] = useState<IntakeFieldUpsertInput[]>([]);

  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const [autoOpenQueue, setAutoOpenQueue] = useState(true);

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
  const queues = queuesQuery.data?.queues ?? [];

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['branch-services', activeBranchId] }),
      queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] }),
      queryClient.invalidateQueries({ queryKey: ['public'] }),
    ]);
  };

  const openQueueMutation = useMutation({
    mutationFn: (service: { id: string; name: string }) => ensureServiceQueueOpen(service, queues),
    onSuccess: async (queue) => {
      await invalidate();
      setFeedback({
        tone: 'success',
        message: `"${queue.name}" is now OPEN for visitors.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const applyStarterMutation = useMutation({
    mutationFn: () => applyStarterServices(activeBranchId!),
    onSuccess: async (data) => {
      let openedCount = 0;
      for (const svc of data.services) {
        if (svc.isActive && svc.walkInEnabled) {
          try {
            await ensureServiceQueueOpen(svc, queues);
            openedCount += 1;
          } catch {
            // Surface service creation even if a queue could not be opened automatically
          }
        }
      }
      await invalidate();
      setFeedback({
        tone: 'success',
        message:
          data.services.length > 0
            ? `Added ${data.services.length} starter ${activeIndustry.displayName} service(s)${openedCount > 0 ? ` and opened ${openedCount} walk-in queue(s)` : ''}.`
            : `All ${activeIndustry.displayName} starter services are already present.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const parsedPrice = priceMajor.trim() ? Math.round(Number(priceMajor) * 100) : null;
      const requiredDocuments = requiredDocsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      return createBranchService(activeBranchId!, {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        category: category.trim() || undefined,
        description: description.trim() || undefined,
        defaultDurationSeconds: Math.max(60, Math.round(durationMinutes * 60)),
        noShowGraceSeconds: Math.max(30, noShowGraceSeconds),
        allowRejoinOnNoShow: allowRejoin,
        oneActiveTicketPerCustomer: onePerCustomer,
        priceMinor: Number.isFinite(parsedPrice) ? parsedPrice : null,
        currency: currency.trim().toUpperCase() || 'INR',
        walkInEnabled,
        appointmentsEnabled,
        allowStaffSelection,
        requiredDocuments,
        customerInstructions: customerInstructions.trim() || undefined,
      });
    },
    onSuccess: async (data) => {
      let openedQueue = false;
      if (autoOpenQueue && data.service.walkInEnabled && data.service.isActive) {
        try {
          await ensureServiceQueueOpen(data.service, queues);
          openedQueue = true;
        } catch {
          // Service still saved; owner can open queue from the table or Live queues
        }
      }
      await invalidate();
      setCode('');
      setName('');
      setCategory('');
      setDescription('');
      setPriceMajor('');
      setRequiredDocsText('');
      setCustomerInstructions('');
      setFeedback({
        tone: 'success',
        message: openedQueue
          ? `Added service "${data.service.name}" and opened its live walk-in queue.`
          : `Added service "${data.service.name}".`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ serviceId, isActive }: { serviceId: string; isActive: boolean }) =>
      updateService(serviceId, { isActive }),
    onSuccess: async (data) => {
      await invalidate();
      setFeedback({
        tone: 'success',
        message: `${data.service.name} is now ${data.service.isActive ? 'active' : 'paused'}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const saveIntakeMutation = useMutation({
    mutationFn: () => replaceServiceIntakeFields(editingIntakeService!.id, intakeDraft),
    onSuccess: async () => {
      await invalidate();
      const svcName = editingIntakeService?.name ?? 'service';
      setEditingIntakeService(null);
      setFeedback({ tone: 'success', message: `Saved check-in intake form for ${svcName}.` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const services = servicesQuery.data?.services ?? [];

  const openIntakeEditor = (service: ServiceDto) => {
    setEditingIntakeService(service);
    setIntakeDraft(
      (service.intakeFields ?? []).map((f, idx) => ({
        key: f.key,
        label: f.label,
        fieldType: f.fieldType,
        required: f.required,
        options: f.options,
        placeholder: f.placeholder,
        helpText: f.helpText,
        sortOrder: idx,
        isActive: f.isActive,
      })),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          eyebrow="Management"
          title="Services"
          description={
            activeBranch
              ? `Configure service catalog, pricing, checklists, and customer intake fields at ${activeBranch.name}.`
              : 'Select a branch to configure services.'
          }
        />
        {canManageOrg && activeBranchId && (
          <Button
            variant="outline"
            loading={applyStarterMutation.isPending}
            onClick={() => applyStarterMutation.mutate()}
          >
            <Sparkles className="h-4 w-4 text-[var(--qf-accent)]" />
            <span>Apply {activeIndustry.displayName} starter services</span>
          </Button>
        )}
      </div>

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
            <CardTitle>Create service</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div>
                <label className="mb-1 block text-xs font-medium">Token prefix</label>
                <input
                  required
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="DOC"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Service name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Document Verification"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Category (optional)</label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Admissions / Styling / OP"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Expected duration (min)</label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 5)}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">No-show grace (sec)</label>
                <input
                  type="number"
                  min={30}
                  max={1800}
                  value={noShowGraceSeconds}
                  onChange={(e) => setNoShowGraceSeconds(Number(e.target.value) || 180)}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Informational fee ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={priceMajor}
                  onChange={(e) => setPriceMajor(e.target.value)}
                  placeholder="Optional"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Currency</label>
                <input
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Description (optional)</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short description shown on check-in screens"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">
                  Required documents / checklist (one per line)
                </label>
                <textarea
                  rows={2}
                  value={requiredDocsText}
                  onChange={(e) => setRequiredDocsText(e.target.value)}
                  placeholder="Student ID Card&#10;Original Marksheet"
                  className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-2.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">
                  Customer instructions (optional)
                </label>
                <textarea
                  rows={2}
                  value={customerInstructions}
                  onChange={(e) => setCustomerInstructions(e.target.value)}
                  placeholder="Arrive 10 minutes before your turn or bring fee receipt"
                  className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-2.5 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={walkInEnabled}
                    onChange={(e) => setWalkInEnabled(e.target.checked)}
                  />
                  <span>Walk-ins enabled</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={appointmentsEnabled}
                    onChange={(e) => setAppointmentsEnabled(e.target.checked)}
                  />
                  <span>Appointments eligible</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={allowStaffSelection}
                    onChange={(e) => setAllowStaffSelection(e.target.checked)}
                  />
                  <span>Allow preferred staff selection</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={allowRejoin}
                    onChange={(e) => setAllowRejoin(e.target.checked)}
                  />
                  <span>Allow rejoin on missed turn</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={onePerCustomer}
                    onChange={(e) => setOnePerCustomer(e.target.checked)}
                  />
                  <span>One active ticket per guest</span>
                </label>
                {walkInEnabled && (
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={autoOpenQueue}
                      onChange={(e) => setAutoOpenQueue(e.target.checked)}
                    />
                    <span>Automatically open walk-in queue</span>
                  </label>
                )}
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <Button type="submit" loading={createMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  <span>Add service</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editingIntakeService && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Check-in intake form — {editingIntakeService.name}</CardTitle>
                <CardDescription>
                  Validated server-side before customers can confirm a queue ticket.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setIntakeDraft((prev) => [
                    ...prev,
                    {
                      key: `field_${prev.length + 1}`,
                      label: 'New Field',
                      fieldType: INTAKE_FIELD_TYPES.TEXT,
                      required: false,
                      options: [],
                      sortOrder: prev.length,
                      isActive: true,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add field</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {intakeDraft.length === 0 ? (
              <p className="text-xs text-[var(--qf-text-muted)]">
                No intake fields configured. Customers join with one click.
              </p>
            ) : (
              intakeDraft.map((field, idx) => (
                <div
                  key={`${field.key}-${idx}`}
                  className="grid gap-2 rounded-lg border border-[var(--qf-border)] p-3 text-xs sm:grid-cols-5"
                >
                  <div>
                    <label className="mb-1 block font-medium">Key</label>
                    <input
                      value={field.key}
                      onChange={(e) =>
                        setIntakeDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, key: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') }
                              : row,
                          ),
                        )
                      }
                      className="h-8 w-full rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Label</label>
                    <input
                      value={field.label}
                      onChange={(e) =>
                        setIntakeDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, label: e.target.value } : row,
                          ),
                        )
                      }
                      className="h-8 w-full rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Type</label>
                    <select
                      value={field.fieldType}
                      onChange={(e) =>
                        setIntakeDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, fieldType: e.target.value as IntakeFieldType }
                              : row,
                          ),
                        )
                      }
                      className="h-8 w-full rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2"
                    >
                      <option value={INTAKE_FIELD_TYPES.TEXT}>Short text</option>
                      <option value={INTAKE_FIELD_TYPES.NUMBER}>Number</option>
                      <option value={INTAKE_FIELD_TYPES.SELECT}>Dropdown options</option>
                      <option value={INTAKE_FIELD_TYPES.BOOLEAN}>Confirmation checkbox</option>
                      <option value={INTAKE_FIELD_TYPES.TEXTAREA}>Notes</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Options (comma-separated)</label>
                    <input
                      disabled={field.fieldType !== INTAKE_FIELD_TYPES.SELECT}
                      value={(field.options ?? []).join(', ')}
                      onChange={(e) =>
                        setIntakeDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx
                              ? {
                                  ...row,
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                }
                              : row,
                          ),
                        )
                      }
                      placeholder="Option A, Option B"
                      className="h-8 w-full rounded border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 disabled:opacity-45"
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <label className="inline-flex h-8 items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={field.required}
                        onChange={(e) =>
                          setIntakeDraft((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx ? { ...row, required: e.target.checked } : row,
                            ),
                          )
                        }
                      />
                      <span>Required</span>
                    </label>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setIntakeDraft((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
            <div className="flex gap-2">
              <Button
                loading={saveIntakeMutation.isPending}
                onClick={() => saveIntakeMutation.mutate()}
              >
                Save intake fields
              </Button>
              <Button variant="ghost" onClick={() => setEditingIntakeService(null)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <DataTable<ServiceDto>
        rows={services}
        getRowKey={(s) => s.id}
        emptyState={
          <EmptyState
            icon={Layers}
            title="No services configured yet"
            description="Apply industry starter services above or create a custom service."
          />
        }
        columns={[
          {
            key: 'name',
            header: 'Service',
            cell: (s) => (
              <div className="flex items-start gap-2.5">
                <Badge tone="accent">{s.code}</Badge>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-medium">{s.name}</p>
                    {s.category && <Badge tone="neutral">{s.category}</Badge>}
                  </div>
                  {s.description && (
                    <p className="text-xs text-[var(--qf-text-muted)]">{s.description}</p>
                  )}
                </div>
              </div>
            ),
          },
          {
            key: 'timing',
            header: 'Pace & Fee',
            cell: (s) => (
              <div className="space-y-0.5 text-xs tabular-nums">
                <p>
                  {formatDurationSeconds(s.defaultDurationSeconds)} base ·{' '}
                  {formatDurationSeconds(s.ewmaDurationSeconds)} observed
                </p>
                <p className="text-[var(--qf-text-muted)]">
                  {formatPriceMinor(s.priceMinor, s.currency)}
                </p>
              </div>
            ),
          },
          {
            key: 'rules',
            header: 'Check-in & Intake',
            cell: (s) => (
              <div className="space-y-0.5 text-xs text-[var(--qf-text-muted)]">
                <p>
                  {s.walkInEnabled ? 'Walk-in' : 'No walk-in'}
                  {s.allowStaffSelection ? ' · Staff choice' : ''}
                </p>
                <p>
                  {s.intakeFields?.length ?? 0} intake field(s) · {s.requiredDocuments.length}{' '}
                  doc(s)
                </p>
              </div>
            ),
          },
          {
            key: 'queue',
            header: 'Walk-in queue',
            cell: (s) => {
              const queue = findBestServiceQueue(s.id, queues);
              if (!s.walkInEnabled) {
                return (
                  <span className="text-xs text-[var(--qf-text-muted)]">Walk-in disabled</span>
                );
              }
              const tone =
                queue?.status === 'OPEN'
                  ? 'success'
                  : queue?.status === 'PAUSED'
                    ? 'warning'
                    : 'neutral';
              return <Badge tone={tone}>{queue?.status ?? 'CLOSED'}</Badge>;
            },
          },
          {
            key: 'status',
            header: 'Status',
            cell: (s) => (
              <Badge tone={s.isActive ? 'success' : 'neutral'}>
                {s.isActive ? 'Active' : 'Inactive'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            cell: (s) => {
              const queue = findBestServiceQueue(s.id, queues);
              const queueClosedOrPaused = s.isActive && s.walkInEnabled && queue?.status !== 'OPEN';
              const isOpeningRow =
                openQueueMutation.isPending && openQueueMutation.variables?.id === s.id;
              const isTogglingRow =
                toggleMutation.isPending && toggleMutation.variables?.serviceId === s.id;
              return canManageOrg ? (
                <div className="flex justify-end gap-1.5">
                  {queueClosedOrPaused && (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={isOpeningRow}
                      onClick={() => openQueueMutation.mutate({ id: s.id, name: s.name })}
                    >
                      {queue?.status === 'PAUSED' ? 'Resume queue' : 'Open queue'}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openIntakeEditor(s)}>
                    <FileText className="h-3.5 w-3.5" />
                    <span>Intake</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={isTogglingRow}
                    onClick={() =>
                      toggleMutation.mutate({ serviceId: s.id, isActive: !s.isActive })
                    }
                  >
                    {s.isActive ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              ) : null;
            },
          },
        ]}
      />
    </div>
  );
}
