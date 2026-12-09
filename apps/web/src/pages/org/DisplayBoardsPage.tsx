import { useQuery } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { Badge, EmptyState, PageHeader, QrPreviewCard } from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { listBranchServices } from '../../lib/api-client';

function BranchQrSection({ branch }: { branch: { id: string; name: string; slug: string } }) {
  const servicesQuery = useQuery({
    queryKey: ['services', branch.id],
    queryFn: () => listBranchServices(branch.id),
  });
  const activeServices = (servicesQuery.data?.services ?? []).filter((svc) => svc.isActive);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--qf-text)]">{branch.name}</h2>
        <Badge tone="neutral">Slug: {branch.slug}</Badge>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <QrPreviewCard
          title="Customer check-in directory"
          subtitle="Visitors scan this QR code to choose a service and receive a live mobile ticket."
          path={`/b/${branch.slug}`}
        />
        <QrPreviewCard
          title="Lobby waiting screen"
          subtitle="Full-screen board showing currently called tokens, clock, and audio chime."
          path={`/display/${branch.slug}`}
        />
        <QrPreviewCard
          title="Touchscreen lobby kiosk"
          subtitle="Auto-resetting walk-in tablet station for visitors without smartphones."
          path={`/kiosk/${branch.slug}`}
        />
        {activeServices.map((service) => (
          <QrPreviewCard
            key={service.id}
            title={`Direct service QR · ${service.name}`}
            subtitle="Takes visitors directly to check-in or appointment slots for this service."
            path={`/b/${branch.slug}/service/${service.slug}`}
            size={112}
          />
        ))}
      </div>
    </div>
  );
}

export function DisplayBoardsPage() {
  const { activeOrgDetail, branches } = useWorkspace();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Display boards, kiosk & QR posters"
        description="Launch lobby displays or kiosk mode, download PNG codes, or print entrance posters."
      />

      {activeOrgDetail && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[var(--qf-text)]">
            {activeOrgDetail.name} portal
          </h2>
          <QrPreviewCard
            title="Organization public storefront"
            subtitle="One QR code showing all active locations, opening hours, and services."
            path={`/business/${activeOrgDetail.slug}`}
          />
        </div>
      )}

      {branches.length === 0 ? (
        <EmptyState
          icon={Monitor}
          title="No branches available"
          description="Create a branch first to generate check-in QR codes, kiosks, and display board URLs."
        />
      ) : (
        <div className="space-y-6">
          {branches.map((branch) => (
            <BranchQrSection key={branch.id} branch={branch} />
          ))}
        </div>
      )}
    </div>
  );
}
