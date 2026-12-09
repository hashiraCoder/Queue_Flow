import {
  INDUSTRIES,
  ORGANIZATION_STATUS,
  type IndustryFeatureFlags,
  type IndustryType,
  type OrganizationStatus,
} from '@queueflow/shared-types';
import { useMutation } from '@tanstack/react-query';
import { RefreshCw, Settings, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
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
  EmptyState,
  PageHeader,
} from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { recomputeDailyAnalytics, updateOrganization } from '../../lib/api-client';

const FEATURE_LABELS: Array<{ key: keyof IndustryFeatureFlags; label: string }> = [
  { key: 'enableStaffSelection', label: 'Allow preferred staff selection' },
  { key: 'enableAppointments', label: 'Enable scheduled appointments' },
  { key: 'enableServicePricing', label: 'Display service pricing / fees' },
  { key: 'enableDocumentChecklists', label: 'Show required document checklists' },
  { key: 'enableKiosk', label: 'Enable lobby kiosk check-in' },
];

export function SettingsPage() {
  const {
    activeOrg,
    activeOrgDetail,
    activeIndustry,
    activeOrgId,
    canManageOrg,
    canAdministerOrg,
    refreshWorkspaces,
  } = useWorkspace();

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [industryDraft, setIndustryDraft] = useState<IndustryType | null>(null);
  const [statusDraft, setStatusDraft] = useState<OrganizationStatus | null>(null);
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<string | null>(null);
  const [websiteDraft, setWebsiteDraft] = useState<string | null>(null);
  const [publicDraft, setPublicDraft] = useState<boolean | null>(null);
  const [featuresDraft, setFeaturesDraft] = useState<Partial<IndustryFeatureFlags> | null>(null);

  const orgName = nameDraft ?? activeOrgDetail?.name ?? activeOrg?.name ?? '';
  const industry = industryDraft ?? activeOrgDetail?.industry ?? activeOrg?.industry ?? 'GENERAL';
  const status = statusDraft ?? activeOrgDetail?.status ?? activeOrg?.status ?? 'ACTIVE';
  const description = descriptionDraft ?? activeOrgDetail?.description ?? '';
  const contactPhone = phoneDraft ?? activeOrgDetail?.contactPhone ?? '';
  const contactEmail = emailDraft ?? activeOrgDetail?.contactEmail ?? '';
  const website = websiteDraft ?? activeOrgDetail?.website ?? '';
  const publicEnabled =
    publicDraft ?? activeOrgDetail?.publicEnabled ?? activeOrg?.publicEnabled ?? true;
  const effectiveFeatures = {
    ...activeIndustry.features,
    ...(featuresDraft ?? {}),
  };

  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const clearDrafts = () => {
    setNameDraft(null);
    setIndustryDraft(null);
    setStatusDraft(null);
    setDescriptionDraft(null);
    setPhoneDraft(null);
    setEmailDraft(null);
    setWebsiteDraft(null);
    setPublicDraft(null);
    setFeaturesDraft(null);
  };

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      updateOrganization(activeOrgId!, {
        name: orgName.trim(),
        industry,
        status,
        description: description.trim() || null,
        contactPhone: contactPhone.trim() || null,
        contactEmail: contactEmail.trim() || null,
        website: website.trim() || null,
        publicEnabled,
        featureOverrides: featuresDraft ?? undefined,
      }),
    onSuccess: async (data) => {
      clearDrafts();
      await refreshWorkspaces();
      setFeedback({
        tone: 'success',
        message: `Saved organization profile for "${data.organization.name}".`,
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const recomputeMutation = useMutation({
    mutationFn: () =>
      recomputeDailyAnalytics({
        organizationId: activeOrgId!,
        from: fromDate,
        to: toDate,
      }),
    onSuccess: (res) =>
      setFeedback({
        tone: 'success',
        message: `Refreshed ${res.upsertedRows} daily metric summary row(s) from ${res.from} to ${res.to}.`,
      }),
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  if (!canManageOrg || !activeOrg) {
    return (
      <EmptyState
        icon={Settings}
        title="Settings restricted"
        description="Organization owners and branch managers can review workspace preferences."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Preferences"
        title="Organization settings"
        description="Configure business identity, industry capabilities, public portal visibility, and maintenance."
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Business profile &amp; industry mode</CardTitle>
                <CardDescription>
                  Displayed on your public organization portal (/business/{activeOrg.slug}) and
                  check-in pages.
                </CardDescription>
              </div>
              <Badge tone="accent">{activeIndustry.displayName}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveProfileMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Organization name</label>
                  <input
                    required
                    value={orgName}
                    disabled={!canAdministerOrg}
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm disabled:opacity-65"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Workspace identifier</label>
                  <input
                    disabled
                    value={activeOrg.slug}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] px-3 font-mono text-xs text-[var(--qf-text-muted)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Industry category</label>
                  <select
                    value={industry}
                    disabled={!canAdministerOrg}
                    onChange={(e) => setIndustryDraft(e.target.value as IndustryType)}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm disabled:opacity-65"
                  >
                    <option value={INDUSTRIES.EDUCATION}>College &amp; Campus</option>
                    <option value={INDUSTRIES.HEALTHCARE}>Clinic &amp; Healthcare</option>
                    <option value={INDUSTRIES.SALON}>Salon &amp; Barbershop</option>
                    <option value={INDUSTRIES.GENERAL}>General Service Desk</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Workspace status</label>
                  <select
                    value={status}
                    disabled={!canAdministerOrg}
                    onChange={(e) => setStatusDraft(e.target.value as OrganizationStatus)}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm disabled:opacity-65"
                  >
                    <option value={ORGANIZATION_STATUS.DRAFT}>Draft</option>
                    <option value={ORGANIZATION_STATUS.ACTIVE}>Active</option>
                    <option value={ORGANIZATION_STATUS.PAUSED}>Paused</option>
                    <option value={ORGANIZATION_STATUS.ARCHIVED}>Archived</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Business description</label>
                <textarea
                  rows={2}
                  value={description}
                  disabled={!canAdministerOrg}
                  onChange={(e) => setDescriptionDraft(e.target.value)}
                  placeholder="Describe your clinic, salon, or campus service desk for visitors"
                  className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-2.5 text-sm disabled:opacity-65"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Contact phone</label>
                  <input
                    value={contactPhone}
                    disabled={!canAdministerOrg}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    placeholder="+91 80 4100 2200"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm disabled:opacity-65"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Contact email</label>
                  <input
                    type="email"
                    value={contactEmail}
                    disabled={!canAdministerOrg}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    placeholder="desk@example.com"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm disabled:opacity-65"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Website</label>
                  <input
                    type="url"
                    value={website}
                    disabled={!canAdministerOrg}
                    onChange={(e) => setWebsiteDraft(e.target.value)}
                    placeholder="https://example.com"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm disabled:opacity-65"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-3">
                <p className="text-xs font-semibold text-[var(--qf-text)]">
                  Industry capabilities &amp; visibility
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={publicEnabled}
                      disabled={!canAdministerOrg}
                      onChange={(e) => setPublicDraft(e.target.checked)}
                    />
                    <span>List organization in public directory</span>
                  </label>
                  {FEATURE_LABELS.map((item) => (
                    <label key={item.key} className="inline-flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={Boolean(effectiveFeatures[item.key])}
                        disabled={!canAdministerOrg}
                        onChange={(e) =>
                          setFeaturesDraft((prev) => ({
                            ...(prev ?? activeOrgDetail?.featureOverrides ?? {}),
                            [item.key]: e.target.checked,
                          }))
                        }
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {canAdministerOrg && (
                <Button type="submit" loading={saveProfileMutation.isPending}>
                  Save business profile
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Onboarding &amp; terminology</CardTitle>
              <CardDescription>
                Industry terminology active across dashboards and customer screens.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--qf-text-muted)]">Customers called</dt>
                <dd className="font-medium">{activeIndustry.terminology.customerLabelPlural}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--qf-text-muted)]">Staff called</dt>
                <dd className="font-medium">{activeIndustry.terminology.staffLabelPlural}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--qf-text-muted)]">Service stations</dt>
                <dd className="font-medium">{activeIndustry.terminology.resourceLabelPlural}</dd>
              </div>
            </dl>
            <Link
              to="/org/onboarding"
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3.5 text-sm font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
            >
              <Sparkles className="h-4 w-4 text-[var(--qf-accent)]" />
              <span>Open setup checklist</span>
            </Link>
          </CardContent>
        </Card>

        {canAdministerOrg && (
          <Card className="lg:col-span-3">
            <CardHeader>
              <div>
                <CardTitle>Administrative analytics maintenance</CardTitle>
                <CardDescription>
                  Manually synchronize pre-aggregated daily reporting summaries for a date window.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  recomputeMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium">From date</label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="h-9 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">To date</label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="h-9 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <Button type="submit" variant="outline" loading={recomputeMutation.isPending}>
                  <RefreshCw className="h-4 w-4" />
                  <span>Recompute daily summaries</span>
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
