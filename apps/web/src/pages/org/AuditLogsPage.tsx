import type { AuditLogDto } from '@queueflow/shared-types';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, DataTable, EmptyState, PageHeader } from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { listAuditLogs } from '../../lib/api-client';
import { formatShortDate } from '../../lib/format';

export function AuditLogsPage() {
  const { activeOrgId, branches, canAdministerOrg } = useWorkspace();
  const [search, setSearch] = useState('');

  const auditQuery = useQuery({
    queryKey: ['audit-logs', activeOrgId],
    queryFn: () => listAuditLogs(activeOrgId!),
    enabled: Boolean(activeOrgId && canAdministerOrg),
  });

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches]);

  const filtered = useMemo(() => {
    const items = auditQuery.data?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.action.toLowerCase().includes(q) ||
        item.resourceType.toLowerCase().includes(q) ||
        JSON.stringify(item.metadata ?? {})
          .toLowerCase()
          .includes(q),
    );
  }, [auditQuery.data?.items, search]);

  if (!canAdministerOrg) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Owner access required"
        description="Only organization owners can review the tenant security and operational audit log."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Audit logs"
        description="Tamper-evident record of configuration, team access, and queue state changes."
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--qf-text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter events..."
              aria-label="Filter audit logs"
              className="h-9 w-56 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] pl-9 pr-3 text-sm"
            />
          </div>
        }
      />

      <DataTable<AuditLogDto>
        rows={filtered}
        getRowKey={(row) => row.id}
        emptyState={
          <EmptyState
            icon={ClipboardList}
            title="No audit events match"
            description="Events will appear automatically as changes occur in this organization."
          />
        }
        columns={[
          {
            key: 'when',
            header: 'Time',
            cell: (row) => (
              <span className="whitespace-nowrap text-xs text-[var(--qf-text-muted)] tabular-nums">
                {formatShortDate(row.createdAt)}
              </span>
            ),
          },
          {
            key: 'action',
            header: 'Event',
            cell: (row) => (
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{row.resourceType}</Badge>
                <span className="font-medium">{row.action.replace(/\./g, ' ')}</span>
              </div>
            ),
          },
          {
            key: 'branch',
            header: 'Scope',
            cell: (row) => (
              <span className="text-xs text-[var(--qf-text-muted)]">
                {row.branchId ? (branchMap.get(row.branchId) ?? 'Branch') : 'Organization'}
              </span>
            ),
          },
          {
            key: 'details',
            header: 'Details',
            cell: (row) => (
              <span className="line-clamp-1 font-mono text-xs text-[var(--qf-text-muted)]">
                {row.metadata ? JSON.stringify(row.metadata) : '—'}
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}
