import { useQuery } from '@tanstack/react-query';
import { Building2, CheckCircle2, Server, Shield } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, DataTable, EmptyState, MetricCard, PageHeader } from '../components/ui';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { fetchHealthLive, fetchHealthReady } from '../lib/api-client';
import { formatDurationSeconds } from '../lib/format';

export function PlatformAdminPage() {
  const navigate = useNavigate();
  const { organizations, setActiveOrgId } = useWorkspace();

  const liveQuery = useQuery({
    queryKey: ['platform', 'health-live'],
    queryFn: fetchHealthLive,
    refetchInterval: 30_000,
  });

  const readyQuery = useQuery({
    queryKey: ['platform', 'health-ready'],
    queryFn: fetchHealthReady,
    refetchInterval: 30_000,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform administration"
        title="Platform overview"
        description="System readiness and tenant directory for platform super-administrators."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="API service"
          value={
            liveQuery.data?.status === 'ok' ? 'Healthy' : liveQuery.isLoading ? '...' : 'Degraded'
          }
          sublabel={
            liveQuery.data
              ? `Uptime: ${formatDurationSeconds(liveQuery.data.uptimeSeconds)}`
              : undefined
          }
          icon={Server}
          tone={liveQuery.data?.status === 'ok' ? 'success' : 'warning'}
        />
        <MetricCard
          label="Primary datastore"
          value={
            readyQuery.data?.database === 'up'
              ? 'Connected'
              : readyQuery.isLoading
                ? '...'
                : 'Unavailable'
          }
          sublabel={readyQuery.data?.status ? `Readiness: ${readyQuery.data.status}` : undefined}
          icon={CheckCircle2}
          tone={readyQuery.data?.database === 'up' ? 'success' : 'critical'}
        />
        <MetricCard
          label="Active organizations"
          value={organizations.length}
          sublabel="Accessible tenant workspaces"
          icon={Building2}
          tone="accent"
        />
      </div>

      <DataTable
        rows={organizations}
        getRowKey={(o) => o.id}
        emptyState={
          <EmptyState
            icon={Shield}
            title="No organizations provisioned yet"
            description="New tenant organizations created by owners will appear here."
          />
        }
        columns={[
          {
            key: 'name',
            header: 'Organization',
            cell: (o) => (
              <div>
                <p className="font-medium">{o.name}</p>
                <p className="font-mono text-xs text-[var(--qf-text-muted)]">{o.slug}</p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            cell: (o) => (
              <Badge tone={o.isActive ? 'success' : 'neutral'}>
                {o.isActive ? 'Active' : 'Inactive'}
              </Badge>
            ),
          },
          {
            key: 'action',
            header: 'Workspace',
            align: 'right',
            cell: (o) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setActiveOrgId(o.id);
                  navigate('/org');
                }}
              >
                Open workspace
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}
