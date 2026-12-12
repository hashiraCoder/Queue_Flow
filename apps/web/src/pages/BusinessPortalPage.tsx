import { BRANCH_OPERATIONAL_STATUS } from '@queueflow/shared-types';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, Globe, Mail, MapPin, Monitor, Phone } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Card, CardContent, EmptyState } from '../components/ui';
import { getPublicOrganizationPortal } from '../lib/api-client';

export function BusinessPortalPage() {
  const { orgSlug = '' } = useParams();

  const portalQuery = useQuery({
    queryKey: ['public', 'organization', orgSlug],
    queryFn: () => getPublicOrganizationPortal(orgSlug),
    enabled: Boolean(orgSlug),
  });

  if (portalQuery.isLoading) {
    return (
      <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
        Loading organization profile...
      </div>
    );
  }

  if (portalQuery.isError || !portalQuery.data) {
    return (
      <EmptyState
        icon={Building2}
        title="Organization portal not found"
        description="This business directory link may be private or no longer active."
        action={
          <Link
            to="/directory"
            className="inline-flex h-9 items-center rounded-lg bg-[var(--qf-accent)] px-4 text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
          >
            Browse public directory
          </Link>
        }
      />
    );
  }

  const { organization, branches } = portalQuery.data;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{organization.template.displayName}</Badge>
                <span className="font-mono text-xs text-[var(--qf-text-muted)]">
                  /business/{organization.slug}
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--qf-text)] sm:text-3xl">
                {organization.name}
              </h1>
              {organization.description && (
                <p className="max-w-2xl text-sm leading-relaxed text-[var(--qf-text-muted)]">
                  {organization.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--qf-border)] pt-3 text-xs text-[var(--qf-text-muted)]">
            {organization.contactPhone && (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                <span>{organization.contactPhone}</span>
              </span>
            )}
            {organization.contactEmail && (
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                <span>{organization.contactEmail}</span>
              </span>
            )}
            {organization.website && (
              <a
                href={organization.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[var(--qf-accent)] hover:underline"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Website</span>
              </a>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--qf-text)]">
            Available locations ({branches.length})
          </h2>
          <span className="text-xs text-[var(--qf-text-muted)]">
            Select a location to view services and join the line
          </span>
        </div>

        {branches.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No active locations published"
            description="Check back soon or contact the organization directly."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {branches.map((branch) => {
              const isOpen = branch.operationalStatus === BRANCH_OPERATIONAL_STATUS.OPEN;
              return (
                <Card key={branch.id} className="flex flex-col justify-between">
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-[var(--qf-text)]">
                          {branch.name}
                        </h3>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--qf-text-muted)]">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span>{branch.address || `Timezone: ${branch.timezone}`}</span>
                        </p>
                      </div>
                      <Badge tone={isOpen ? 'success' : 'warning'}>
                        {isOpen ? 'Open' : branch.operationalStatus.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    {!isOpen && branch.temporaryClosureReason && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        {branch.temporaryClosureReason}
                      </p>
                    )}
                  </CardContent>
                  <div className="flex items-center justify-between border-t border-[var(--qf-border)] px-5 py-3">
                    <Link
                      to={`/b/${branch.slug}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--qf-accent)] hover:underline"
                    >
                      <span>View services &amp; check in</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to={`/display/${branch.slug}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--qf-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)]"
                    >
                      <Monitor className="h-3 w-3" />
                      <span>Lobby screen</span>
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
