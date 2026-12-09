import { INDUSTRIES, type IndustryType } from '@queueflow/shared-types';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, MapPin, Monitor, Search, Ticket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { Badge, Card, CardContent, EmptyState } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { listMyTickets, listPublicBranches } from '../lib/api-client';
import { formatEtaMinutes } from '../lib/format';

const INDUSTRY_FILTERS: Array<{ id: 'ALL' | IndustryType; label: string }> = [
  { id: 'ALL', label: 'All sectors' },
  { id: INDUSTRIES.EDUCATION, label: 'Campuses' },
  { id: INDUSTRIES.HEALTHCARE, label: 'Clinics' },
  { id: INDUSTRIES.SALON, label: 'Salons' },
  { id: INDUSTRIES.GENERAL, label: 'General' },
];

export function HomePage() {
  const { auth } = useAuth();
  const [search, setSearch] = useState('');
  const [industryFilter, setIndustryFilter] = useState<'ALL' | IndustryType>('ALL');

  const branchesQuery = useQuery({
    queryKey: ['public', 'branches'],
    queryFn: listPublicBranches,
  });

  const myTicketsQuery = useQuery({
    queryKey: ['tickets', 'my'],
    queryFn: listMyTickets,
    enabled: Boolean(auth?.authenticated),
  });

  const activeTickets = useMemo(
    () =>
      (myTicketsQuery.data?.tickets ?? []).filter((t) =>
        ['WAITING', 'CALLED', 'SERVING'].includes(t.status),
      ),
    [myTicketsQuery.data?.tickets],
  );

  const filteredBranches = useMemo(() => {
    const branches = branchesQuery.data?.branches ?? [];
    const q = search.trim().toLowerCase();
    return branches.filter((b) => {
      if (industryFilter !== 'ALL' && b.industry !== industryFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.organizationName.toLowerCase().includes(q) ||
        (b.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [branchesQuery.data?.branches, search, industryFilter]);

  return (
    <div className="space-y-8">
      {/* Compact Welcome & Search */}
      <section className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-5 sm:p-7">
        <div className="max-w-2xl space-y-3">
          <Badge tone="accent">Self check-in &amp; live queue tracking</Badge>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--qf-text)] sm:text-3xl">
            Skip the waiting room line
          </h1>
          <p className="text-sm leading-relaxed text-[var(--qf-text-muted)]">
            Find your service location below, choose a service, and track your live turn directly
            from your phone—no app download required.
          </p>
          <div className="relative pt-1">
            <Search className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-[var(--qf-text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by location, organization, or address..."
              aria-label="Search service locations"
              className="h-11 w-full rounded-[10px] border border-[var(--qf-border)] bg-[var(--qf-bg)] pl-10 pr-4 text-sm text-[var(--qf-text)] placeholder:text-[var(--qf-text-muted)]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Filter by industry">
            {INDUSTRY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setIndustryFilter(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  industryFilter === f.id
                    ? 'bg-[#4F46E5] text-white dark:bg-[#818CF8] dark:text-[#0B1120]'
                    : 'border border-[var(--qf-border)] bg-[var(--qf-bg)] text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Active Tickets Strip */}
      {activeTickets.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--qf-text)]">
              <Ticket className="h-4 w-4 text-[var(--qf-accent)]" />
              <span>Your active ticket{activeTickets.length > 1 ? 's' : ''}</span>
            </h2>
            <Link
              to="/my-tickets"
              className="text-xs font-medium text-[var(--qf-accent)] hover:underline"
            >
              View all tickets
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeTickets.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/t/${ticket.id}`}
                className="flex items-center justify-between rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-4 transition-colors hover:border-[var(--qf-accent)]"
              >
                <div>
                  <p className="font-mono text-xl font-bold text-[var(--qf-accent)]">
                    {ticket.displayToken}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--qf-text-muted)]">
                    {ticket.counterName
                      ? `Proceed to ${ticket.counterName}`
                      : `${ticket.peopleAhead} ahead · ${formatEtaMinutes(ticket.estimatedWaitSeconds)}`}
                  </p>
                </div>
                <StatusBadge status={ticket.status} />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Searchable Location Directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--qf-text)]">Service locations</h2>
            <p className="text-xs text-[var(--qf-text-muted)]">
              Choose a branch to view available services and open queues.
            </p>
          </div>
          {branchesQuery.data && (
            <span className="text-xs text-[var(--qf-text-muted)] tabular-nums">
              {filteredBranches.length} location{filteredBranches.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {branchesQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)]"
              />
            ))}
          </div>
        ) : branchesQuery.isError ? (
          <EmptyState
            icon={MapPin}
            title="Locations temporarily unavailable"
            description="We could not load active service locations right now. Please try refreshing in a moment."
          />
        ) : filteredBranches.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title={search.trim() ? 'No matching locations' : 'No public locations open yet'}
            description={
              search.trim()
                ? 'Try clearing your search or checking a different organization name.'
                : 'Organizations that publish a service branch will appear here for check-in.'
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredBranches.map((branch) => (
              <Card
                key={branch.id}
                className="flex min-w-0 flex-col justify-between overflow-hidden"
              >
                <CardContent className="space-y-3 pt-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/business/${branch.organizationSlug}`}
                        className="flex max-w-full items-center gap-1.5 text-xs font-medium text-[var(--qf-accent)] hover:underline"
                      >
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{branch.organizationName}</span>
                      </Link>
                      <h3 className="mt-1 truncate text-base font-semibold text-[var(--qf-text)]">
                        {branch.name}
                      </h3>
                    </div>
                    <Badge
                      tone={
                        branch.operationalStatus === 'OPEN'
                          ? 'success'
                          : branch.operationalStatus === 'CLOSED'
                            ? 'critical'
                            : 'warning'
                      }
                    >
                      {branch.operationalStatus === 'OPEN'
                        ? 'Open'
                        : branch.operationalStatus.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <p className="flex items-start gap-1.5 text-xs text-[var(--qf-text-muted)]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{branch.address || `Timezone: ${branch.timezone}`}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="neutral">{branch.industry}</Badge>
                  </div>
                </CardContent>
                <div className="flex items-center justify-between gap-2 border-t border-[var(--qf-border)] px-5 py-3">
                  <Link
                    to={`/b/${branch.slug}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--qf-accent)] hover:underline"
                  >
                    <span>View services &amp; check in</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to={`/display/${branch.slug}`}
                    aria-label={`Lobby board for ${branch.name}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--qf-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]"
                  >
                    <Monitor className="h-3 w-3" />
                    <span>Board</span>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Organization CTA Strip */}
      <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-semibold text-[var(--qf-text)]">
            Managing queues for an organization?
          </h2>
          <p className="mt-0.5 text-xs text-[var(--qf-text-muted)]">
            Configure service counters, open walk-in queues, and display live turn status.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/login"
            className="inline-flex h-9 items-center rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
          >
            Staff sign in
          </Link>
          <Link
            to="/org/onboarding"
            className="inline-flex h-9 items-center rounded-lg bg-[#4F46E5] px-3.5 text-xs font-semibold text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
          >
            Set up workspace
          </Link>
        </div>
      </section>
    </div>
  );
}
