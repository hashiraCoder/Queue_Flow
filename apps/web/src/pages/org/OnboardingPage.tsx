import {
  INDUSTRIES,
  QUEUE_STATUS,
  type IndustryFeatureFlags,
  type IndustryType,
} from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, ChevronRight, Sparkles } from 'lucide-react';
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
  PageHeader,
  QrPreviewCard,
} from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import {
  applyStarterServices,
  assignStaffCounter,
  createBranch,
  createBranchCounter,
  createBranchService,
  createBranchStaff,
  createOrganization,
  createServiceQueue,
  listBranchCounters,
  listBranchQueues,
  listBranchServices,
  listBranchStaff,
  listIndustries,
  transitionQueueState,
  updateBranchHours,
  updateOrganization,
} from '../../lib/api-client';
import { slugifyInput } from '../../lib/format';
import {
  readOnboardingState,
  saveOnboardingStep,
  setOnboardingDismissed,
  type OnboardingStepKey,
} from '../../lib/onboarding';

const STEPS: Array<{ key: OnboardingStepKey; label: string; summary: string }> = [
  { key: 'industry', label: '1. Industry', summary: 'Tailor vocabulary & starter templates' },
  { key: 'organization', label: '2. Business info', summary: 'Create or confirm your workspace' },
  { key: 'branch', label: '3. Location & hours', summary: 'Add branch & weekly schedule' },
  { key: 'services', label: '4. Services', summary: 'Apply templates or add services' },
  { key: 'resources', label: '5. Team & stations', summary: 'Add staff & service stations' },
  { key: 'policies', label: '6. Policies', summary: 'Configure booking & guest rules' },
  { key: 'publish', label: '7. Go live', summary: 'Open queue & share QR check-in' },
];

export function OnboardingPage() {
  const queryClient = useQueryClient();
  const {
    organizations,
    activeOrg,
    activeOrgDetail,
    activeIndustry,
    activeOrgId,
    branches,
    activeBranch,
    activeBranchId,
    setActiveOrgId,
    setActiveBranchId,
    refreshWorkspaces,
  } = useWorkspace();

  const [manualStepByOrg, setManualStepByOrg] = useState<Record<string, OnboardingStepKey>>({});
  const [unboundStep, setUnboundStep] = useState<OnboardingStepKey>('industry');
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  // Step 1: Industry
  const [selectedIndustry, setSelectedIndustry] = useState<IndustryType>(INDUSTRIES.EDUCATION);

  // Step 2: Organization info
  const [orgName, setOrgName] = useState('');
  const [orgSlug, setOrgSlug] = useState('');
  const [orgSlugTouched, setOrgSlugTouched] = useState(false);
  const [orgPhone, setOrgPhone] = useState('');
  const [orgDescription, setOrgDescription] = useState('');

  // Step 3: Branch + standard hours
  const [branchName, setBranchName] = useState('');
  const [branchSlug, setBranchSlug] = useState('');
  const [branchSlugTouched, setBranchSlugTouched] = useState(false);
  const [branchTimezone, setBranchTimezone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  });
  const [branchAddress, setBranchAddress] = useState('');
  const [applyDefaultHours, setApplyDefaultHours] = useState(true);

  // Step 4: Services
  const [serviceCode, setServiceCode] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [serviceMinutes, setServiceMinutes] = useState(10);
  const [noShowGraceSeconds, setNoShowGraceSeconds] = useState(180);

  // Step 5: Resources (Station + Staff)
  const [counterName, setCounterName] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [staffName, setStaffName] = useState('');
  const [staffTitle, setStaffTitle] = useState('');

  // Step 7: Open queue & publish
  const [queueName, setQueueName] = useState('Main Queue');
  const [queueServiceId, setQueueServiceId] = useState('');

  const industriesQuery = useQuery({
    queryKey: ['industries'],
    queryFn: listIndustries,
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
  const staffQuery = useQuery({
    queryKey: ['branch-staff', activeBranchId],
    queryFn: () => listBranchStaff(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });
  const queuesQuery = useQuery({
    queryKey: ['branch-queues', activeBranchId],
    queryFn: () => listBranchQueues(activeBranchId!),
    enabled: Boolean(activeBranchId),
  });

  const industries = industriesQuery.data?.industries ?? [];
  const services = useMemo(
    () => servicesQuery.data?.services ?? [],
    [servicesQuery.data?.services],
  );
  const counters = useMemo(
    () => countersQuery.data?.counters ?? [],
    [countersQuery.data?.counters],
  );
  const staffList = staffQuery.data?.staff ?? [];
  const queues = useMemo(() => queuesQuery.data?.queues ?? [], [queuesQuery.data?.queues]);
  const openQueues = queues.filter((q) => q.status === QUEUE_STATUS.OPEN);

  const effectiveServiceIds =
    selectedServiceIds.length > 0 ? selectedServiceIds : services[0] ? [services[0].id] : [];
  const effectiveQueueServiceId = queueServiceId || services[0]?.id || '';

  const derivedStep: OnboardingStepKey = useMemo(() => {
    if (organizations.length === 0 || !activeOrgId) return unboundStep;
    if (branches.length === 0) return 'branch';
    if (services.length === 0) return 'services';
    if (counters.length === 0) return 'resources';
    if (openQueues.length === 0) return 'publish';
    return readOnboardingState().lastStepByOrgId[activeOrgId] ?? 'publish';
  }, [
    organizations.length,
    activeOrgId,
    unboundStep,
    branches.length,
    services.length,
    counters.length,
    openQueues.length,
  ]);

  const step: OnboardingStepKey =
    (activeOrgId ? manualStepByOrg[activeOrgId] : undefined) ?? derivedStep;

  function selectStep(next: OnboardingStepKey) {
    setFeedback(null);
    if (activeOrgId) {
      setManualStepByOrg((prev) => ({ ...prev, [activeOrgId]: next }));
      saveOnboardingStep(activeOrgId, next);
    } else {
      setUnboundStep(next);
    }
  }

  const updateIndustryMutation = useMutation({
    mutationFn: (industry: IndustryType) => updateOrganization(activeOrgId!, { industry }),
    onSuccess: async (data) => {
      await refreshWorkspaces();
      selectStep('organization');
      setFeedback({
        tone: 'success',
        message: `Workspace tailored for ${data.organization.industry}.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createOrgMutation = useMutation({
    mutationFn: () =>
      createOrganization({
        name: orgName.trim(),
        slug: orgSlug.trim(),
        industry: selectedIndustry,
        description: orgDescription.trim() || undefined,
        contactPhone: orgPhone.trim() || undefined,
      }),
    onSuccess: async (data) => {
      await refreshWorkspaces();
      setActiveOrgId(data.organization.id);
      saveOnboardingStep(data.organization.id, 'branch');
      setManualStepByOrg((prev) => ({ ...prev, [data.organization.id]: 'branch' }));
      setOrgName('');
      setOrgSlug('');
      setOrgDescription('');
      setOrgPhone('');
      setFeedback({
        tone: 'success',
        message: `Created organization "${data.organization.name}".`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createBranchMutation = useMutation({
    mutationFn: async () => {
      const created = await createBranch(activeOrgId!, {
        name: branchName.trim(),
        slug: branchSlug.trim(),
        timezone: branchTimezone.trim() || 'UTC',
        address: branchAddress.trim() || undefined,
      });
      if (applyDefaultHours) {
        await updateBranchHours(
          created.branch.id,
          Array.from({ length: 7 }, (_, dayOfWeek) => ({
            dayOfWeek,
            isClosed: dayOfWeek === 0,
            openTime: dayOfWeek === 0 ? null : '09:00',
            closeTime: dayOfWeek === 0 ? null : dayOfWeek === 6 ? '16:00' : '18:00',
          })),
        );
      }
      return created;
    },
    onSuccess: async (data) => {
      await refreshWorkspaces();
      setActiveBranchId(data.branch.id);
      selectStep('services');
      setBranchName('');
      setBranchSlug('');
      setBranchAddress('');
      setFeedback({ tone: 'success', message: `Created branch "${data.branch.name}".` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const applyStarterMutation = useMutation({
    mutationFn: () => applyStarterServices(activeBranchId!),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-services', activeBranchId] });
      setFeedback({
        tone: 'success',
        message:
          data.services.length > 0
            ? `Added ${data.services.length} starter ${activeIndustry.displayName} service(s).`
            : 'All starter services for this industry are already configured.',
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createServiceMutation = useMutation({
    mutationFn: () =>
      createBranchService(activeBranchId!, {
        code: serviceCode.trim().toUpperCase(),
        name: serviceName.trim(),
        defaultDurationSeconds: Math.max(60, Math.round(serviceMinutes * 60)),
        noShowGraceSeconds: Math.max(30, noShowGraceSeconds),
        allowRejoinOnNoShow: activeIndustry.defaultQueuePolicy.allowRejoinOnNoShow,
        oneActiveTicketPerCustomer: activeIndustry.defaultQueuePolicy.oneActiveTicketPerCustomer,
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['branch-services', activeBranchId] });
      setServiceCode('');
      setServiceName('');
      setSelectedServiceIds((prev) => Array.from(new Set([...prev, data.service.id])));
      if (!queueServiceId) setQueueServiceId(data.service.id);
      setFeedback({ tone: 'success', message: `Added service "${data.service.name}".` });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createCounterMutation = useMutation({
    mutationFn: async () => {
      const stationName =
        counterName.trim() || `${activeIndustry.terminology.resourceLabel} ${counters.length + 1}`;
      const createdCounter = await createBranchCounter(activeBranchId!, {
        name: stationName,
        serviceIds: effectiveServiceIds,
        activeServiceId: effectiveServiceIds[0] ?? null,
      });
      if (staffName.trim()) {
        const createdStaff = await createBranchStaff(activeBranchId!, {
          displayName: staffName.trim(),
          title: staffTitle.trim() || undefined,
          serviceIds: effectiveServiceIds,
        });
        await assignStaffCounter(createdStaff.staff.id, createdCounter.counter.id);
      }
      return createdCounter;
    },
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branch-counters', activeBranchId] }),
        queryClient.invalidateQueries({ queryKey: ['branch-staff', activeBranchId] }),
      ]);
      setCounterName('');
      setStaffName('');
      setStaffTitle('');
      setFeedback({
        tone: 'success',
        message: `Added ${activeIndustry.terminology.resourceLabel.toLowerCase()} "${data.counter.name}".`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const togglePolicyMutation = useMutation({
    mutationFn: ({ key, value }: { key: keyof IndustryFeatureFlags; value: boolean }) =>
      updateOrganization(activeOrgId!, {
        featureOverrides: {
          ...(activeOrgDetail?.featureOverrides ?? {}),
          [key]: value,
        },
      }),
    onSuccess: async () => {
      await refreshWorkspaces();
      setFeedback({ tone: 'success', message: 'Updated workspace policy settings.' });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const createAndOpenQueueMutation = useMutation({
    mutationFn: async () => {
      const created = await createServiceQueue(effectiveQueueServiceId, {
        name: queueName.trim() || 'Main Queue',
      });
      const opened = await transitionQueueState(created.queue.id, 'open');
      if (activeOrgId && !activeOrgDetail?.onboardingCompletedAt) {
        await updateOrganization(activeOrgId, { markOnboardingComplete: true });
      }
      return opened;
    },
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branch-queues', activeBranchId] }),
        refreshWorkspaces(),
      ]);
      if (activeOrgId) {
        saveOnboardingStep(activeOrgId, 'publish');
        setOnboardingDismissed(activeOrgId, true);
      }
      setFeedback({
        tone: 'success',
        message: `Queue "${data.queue.name}" is now OPEN and visible to visitors.`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const stepCompleted: Record<OnboardingStepKey, boolean> = {
    industry: Boolean(activeOrgId ? activeIndustry.id : selectedIndustry),
    organization: Boolean(activeOrgId),
    branch: branches.length > 0,
    services: services.length > 0,
    resources: counters.length > 0,
    policies: Boolean(activeOrgId),
    publish: openQueues.length > 0,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Guided setup"
        title="Launch your service location"
        description="Configure your industry mode, location hours, services, team assignments, and live QR check-in."
        actions={
          activeOrgId ? (
            <Link
              to="/org"
              className="inline-flex h-9 items-center rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3.5 text-sm font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
            >
              Return to overview
            </Link>
          ) : undefined
        }
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* 7-Step Horizontal Stepper */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {STEPS.map((item) => {
          const done = stepCompleted[item.key];
          const active = step === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => selectStep(item.key)}
              className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)]'
                  : 'border-[var(--qf-border)] bg-[var(--qf-surface)] hover:bg-[var(--qf-surface-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--qf-text)]">{item.label}</span>
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--qf-text-muted)]" />
                )}
              </div>
              <span className="mt-1 text-[11px] text-[var(--qf-text-muted)]">{item.summary}</span>
            </button>
          );
        })}
      </div>

      {step === 'industry' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Step 1 — Select your service industry</CardTitle>
              <CardDescription>
                QueueFlow adapts terminology, starter services, and customer intake forms
                automatically.
              </CardDescription>
            </div>
            {activeOrg && <Badge tone="accent">{activeIndustry.displayName}</Badge>}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {industries.map((tpl) => {
                const isSelected = activeOrgId
                  ? activeIndustry.id === tpl.id
                  : selectedIndustry === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      if (activeOrgId) {
                        updateIndustryMutation.mutate(tpl.id);
                      } else {
                        setSelectedIndustry(tpl.id);
                      }
                    }}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)]'
                        : 'border-[var(--qf-border)] bg-[var(--qf-surface)] hover:bg-[var(--qf-surface-subtle)]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--qf-text)]">
                          {tpl.displayName}
                        </span>
                        <Badge tone="neutral">{tpl.starterServices.length} templates</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--qf-text-muted)]">{tpl.summary}</p>
                    </div>
                    <p className="mt-3 text-[11px] font-medium text-[var(--qf-accent)]">
                      {tpl.terminology.customerLabelPlural} · {tpl.terminology.staffLabelPlural} ·{' '}
                      {tpl.terminology.resourceLabelPlural}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end">
              <Button onClick={() => selectStep('organization')}>
                <span>Continue to business info</span>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 'organization' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Step 2 — Business profile &amp; workspace</CardTitle>
              <CardDescription>
                Create a new organization or continue setting up {activeOrg?.name ?? 'your team'}.
              </CardDescription>
            </div>
            {activeOrg && <Badge tone="success">Active: {activeOrg.name}</Badge>}
          </CardHeader>
          <CardContent className="space-y-5">
            {organizations.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-4">
                <div>
                  <p className="text-sm font-medium">Continue with {activeOrg?.name}</p>
                  <p className="text-xs text-[var(--qf-text-muted)]">
                    Mode: {activeIndustry.displayName} · Public link: /business/{activeOrg?.slug}
                  </p>
                </div>
                <Button onClick={() => selectStep('branch')}>
                  <span>Continue to location setup</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createOrgMutation.mutate();
              }}
              className="grid gap-4 sm:grid-cols-2"
            >
              <div>
                <label className="mb-1 block text-xs font-medium">Organization name</label>
                <input
                  required
                  value={orgName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOrgName(val);
                    if (!orgSlugTouched) setOrgSlug(slugifyInput(val));
                  }}
                  placeholder="Acme Service Center"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Workspace slug</label>
                <input
                  required
                  value={orgSlug}
                  onChange={(e) => {
                    setOrgSlugTouched(true);
                    setOrgSlug(slugifyInput(e.target.value));
                  }}
                  placeholder="acme-service-center"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Contact phone (optional)</label>
                <input
                  value={orgPhone}
                  onChange={(e) => setOrgPhone(e.target.value)}
                  placeholder="+91 80 4100 2200"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Short tagline (optional)</label>
                <input
                  value={orgDescription}
                  onChange={(e) => setOrgDescription(e.target.value)}
                  placeholder="Walk-in and scheduled desk service"
                  className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" loading={createOrgMutation.isPending}>
                  Create organization &amp; continue
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {step === 'branch' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Step 3 — First branch &amp; operating hours</CardTitle>
              <CardDescription>
                Visitors search by branch location and see hours before joining a queue.
              </CardDescription>
            </div>
            {branches.length > 0 && <Badge tone="success">{branches.length} branch ready</Badge>}
          </CardHeader>
          <CardContent className="space-y-5">
            {!activeOrgId ? (
              <AlertBanner
                tone="warning"
                message="Create or select an organization in Step 2 first."
              />
            ) : (
              <>
                {branches.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-4">
                    <div>
                      <p className="text-sm font-medium">Active branch: {activeBranch?.name}</p>
                      <p className="text-xs text-[var(--qf-text-muted)]">
                        Customer check-in link: /b/{activeBranch?.slug}
                      </p>
                    </div>
                    <Button onClick={() => selectStep('services')}>
                      <span>Continue to services</span>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}

                <form
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    createBranchMutation.mutate();
                  }}
                  className="grid gap-4 sm:grid-cols-2"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium">Branch name</label>
                    <input
                      required
                      value={branchName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBranchName(val);
                        if (!branchSlugTouched) setBranchSlug(slugifyInput(val));
                      }}
                      placeholder="Main Block Reception"
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Public link slug</label>
                    <input
                      required
                      value={branchSlug}
                      onChange={(e) => {
                        setBranchSlugTouched(true);
                        setBranchSlug(slugifyInput(e.target.value));
                      }}
                      placeholder="main-block"
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Timezone</label>
                    <input
                      required
                      value={branchTimezone}
                      onChange={(e) => setBranchTimezone(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Address (optional)</label>
                    <input
                      value={branchAddress}
                      onChange={(e) => setBranchAddress(e.target.value)}
                      placeholder="120 Main St, Building B"
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="inline-flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={applyDefaultHours}
                        onChange={(e) => setApplyDefaultHours(e.target.checked)}
                      />
                      <span>Initialize standard Mon–Sat operating hours (9:00–18:00)</span>
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" loading={createBranchMutation.isPending}>
                      Create branch &amp; continue
                    </Button>
                  </div>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {step === 'services' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Step 4 — Configure services</CardTitle>
                <CardDescription>
                  Use starter {activeIndustry.displayName} services or define custom services.
                </CardDescription>
              </div>
              {activeBranchId && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={applyStarterMutation.isPending}
                  onClick={() => applyStarterMutation.mutate()}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                  <span>Apply {activeIndustry.displayName} starters</span>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {!activeBranchId ? (
              <AlertBanner tone="warning" message="Create a branch in Step 3 first." />
            ) : (
              <>
                {services.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--qf-text-muted)]">
                        Active services ({services.length})
                      </p>
                      <Button size="sm" onClick={() => selectStep('resources')}>
                        <span>Continue to team &amp; stations</span>
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {services.map((svc) => (
                        <Badge key={svc.id} tone="accent">
                          <Check className="h-3 w-3" />
                          {svc.code} · {svc.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    createServiceMutation.mutate();
                  }}
                  className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium">Token prefix code</label>
                    <input
                      required
                      maxLength={8}
                      value={serviceCode}
                      onChange={(e) => setServiceCode(e.target.value.toUpperCase())}
                      placeholder="GEN"
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Service name</label>
                    <input
                      required
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      placeholder="General Desk"
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Duration (minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={serviceMinutes}
                      onChange={(e) => setServiceMinutes(Number(e.target.value) || 5)}
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      No-show grace (seconds)
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={1800}
                      value={noShowGraceSeconds}
                      onChange={(e) => setNoShowGraceSeconds(Number(e.target.value) || 120)}
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
                    <Button type="submit" loading={createServiceMutation.isPending}>
                      Add custom service
                    </Button>
                    {services.length > 0 && (
                      <Button variant="outline" onClick={() => selectStep('resources')}>
                        Next: Configure{' '}
                        {activeIndustry.terminology.resourceLabelPlural.toLowerCase()}
                      </Button>
                    )}
                  </div>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {step === 'resources' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>
                Step 5 — Configure {activeIndustry.terminology.resourceLabelPlural.toLowerCase()}{' '}
                &amp; {activeIndustry.terminology.staffLabelPlural.toLowerCase()}
              </CardTitle>
              <CardDescription>
                Add at least one {activeIndustry.terminology.resourceLabel.toLowerCase()} and assign
                eligible services and {activeIndustry.terminology.staffLabelPlural.toLowerCase()}.
              </CardDescription>
            </div>
            {counters.length > 0 && (
              <Badge tone="success">
                {counters.length} station(s) · {staffList.length} staff
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            {services.length === 0 ? (
              <AlertBanner
                tone="warning"
                message="Add at least one service in Step 4 before creating stations."
              />
            ) : (
              <>
                {counters.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--qf-text-muted)]">
                        Ready {activeIndustry.terminology.resourceLabelPlural.toLowerCase()} (
                        {counters.length})
                      </p>
                      <Button size="sm" onClick={() => selectStep('policies')}>
                        <span>Continue to policies</span>
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {counters.map((ctr) => (
                        <Badge key={ctr.id} tone="info">
                          {ctr.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    createCounterMutation.mutate();
                  }}
                  className="space-y-4"
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium">
                        {activeIndustry.terminology.resourceLabel} name
                      </label>
                      <input
                        required
                        value={counterName}
                        onChange={(e) => setCounterName(e.target.value)}
                        placeholder={`${activeIndustry.terminology.resourceLabel} 1`}
                        className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">
                        Assign {activeIndustry.terminology.staffLabel.toLowerCase()} (optional)
                      </label>
                      <input
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder={`e.g., ${activeIndustry.terminology.staffLabel} Name`}
                        className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Role / specialty</label>
                      <input
                        value={staffTitle}
                        onChange={(e) => setStaffTitle(e.target.value)}
                        placeholder={activeIndustry.suggestedRoles[0] ?? 'Specialist'}
                        className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium">Eligible services</p>
                    <div className="flex flex-wrap gap-2">
                      {services.map((svc) => {
                        const checked = effectiveServiceIds.includes(svc.id);
                        return (
                          <label
                            key={svc.id}
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                              checked
                                ? 'border-[var(--qf-accent)] bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                                : 'border-[var(--qf-border)] bg-[var(--qf-surface)] text-[var(--qf-text)]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedServiceIds((prev) => {
                                  const base = prev.length > 0 ? prev : effectiveServiceIds;
                                  return base.includes(svc.id)
                                    ? base.filter((id) => id !== svc.id)
                                    : [...base, svc.id];
                                })
                              }
                            />
                            <span>
                              {svc.code} · {svc.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      disabled={effectiveServiceIds.length === 0}
                      loading={createCounterMutation.isPending}
                    >
                      Add {activeIndustry.terminology.resourceLabel.toLowerCase()}
                    </Button>
                    {counters.length > 0 && (
                      <Button variant="outline" onClick={() => selectStep('policies')}>
                        Next: Operational policies
                      </Button>
                    )}
                  </div>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {step === 'policies' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Step 6 — Customer &amp; operational policies</CardTitle>
              <CardDescription>
                Customize capabilities enabled across check-in pages and the operator desk.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  [
                    'enableStaffSelection',
                    `Allow selecting preferred ${activeIndustry.terminology.staffLabel.toLowerCase()}`,
                  ],
                  ['enableDocumentChecklists', 'Display document readiness checklists'],
                  ['enableServicePricing', 'Show informational service fees'],
                  ['enableKiosk', 'Enable self-service lobby kiosk check-in'],
                ] as Array<[keyof IndustryFeatureFlags, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between rounded-xl border border-[var(--qf-border)] px-4 py-3 text-xs font-medium"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeIndustry.features[key])}
                    disabled={togglePolicyMutation.isPending}
                    onChange={(e) => togglePolicyMutation.mutate({ key, value: e.target.checked })}
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end">
              <Button onClick={() => selectStep('publish')}>
                <span>Next: Open queue &amp; go live</span>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 'publish' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Step 7 — Open live queue &amp; share QR check-in</CardTitle>
                <CardDescription>
                  Opening a queue allows walk-in and mobile{' '}
                  {activeIndustry.terminology.customerLabelPlural.toLowerCase()} to join right away.
                </CardDescription>
              </div>
              {openQueues.length > 0 && (
                <Badge tone="success">
                  <Sparkles className="h-3 w-3" />
                  {openQueues.length} open queue(s)
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {services.length === 0 ? (
                <AlertBanner
                  tone="warning"
                  message="Add a service in Step 4 before opening a queue."
                />
              ) : (
                <form
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    createAndOpenQueueMutation.mutate();
                  }}
                  className="grid gap-4 sm:grid-cols-3"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium">Service</label>
                    <select
                      value={effectiveQueueServiceId}
                      onChange={(e) => setQueueServiceId(e.target.value)}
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
                      value={queueName}
                      onChange={(e) => setQueueName(e.target.value)}
                      placeholder="Morning Walk-In"
                      className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="submit"
                      disabled={!effectiveQueueServiceId}
                      loading={createAndOpenQueueMutation.isPending}
                      className="w-full sm:w-auto"
                    >
                      Create &amp; open queue
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {activeBranch && (
            <div className="grid gap-4 lg:grid-cols-2">
              <QrPreviewCard
                title="Customer self check-in QR"
                subtitle="Place at the entrance so visitors scan and join from their phone."
                path={`/b/${activeBranch.slug}`}
              />
              <QrPreviewCard
                title="Waiting area display screen"
                subtitle="Open on a lobby monitor or TV to display currently called tokens."
                path={`/display/${activeBranch.slug}`}
              />
            </div>
          )}

          {openQueues.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <Link
                to="/operator"
                className="inline-flex h-9 items-center rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-4 text-sm font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
              >
                Open Counter Desk
              </Link>
              <Link
                to="/org"
                className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
              >
                Go to Operations Overview
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
