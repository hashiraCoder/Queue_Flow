import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { useWorkspace, WorkspaceProvider } from './contexts/WorkspaceContext';
import { ApiClientError } from './lib/api-client';
import {
  AuthLayout,
  CustomerLayout,
  OperatorLayout,
  OrganizationLayout,
  PlatformAdminLayout,
  PublicDisplayLayout,
  PublicLayout,
} from './layouts';
import { HomePage } from './pages/HomePage';

const MarketingLandingPage = lazy(() =>
  import('./pages/MarketingLandingPage').then((m) => ({ default: m.MarketingLandingPage })),
);

const AcceptInvitationPage = lazy(() =>
  import('./pages/AcceptInvitationPage').then((m) => ({ default: m.AcceptInvitationPage })),
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const BranchDirectoryPage = lazy(() =>
  import('./pages/BranchDirectoryPage').then((m) => ({ default: m.BranchDirectoryPage })),
);
const BusinessPortalPage = lazy(() =>
  import('./pages/BusinessPortalPage').then((m) => ({ default: m.BusinessPortalPage })),
);
const ServiceCheckInPage = lazy(() =>
  import('./pages/ServiceCheckInPage').then((m) => ({ default: m.ServiceCheckInPage })),
);
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const MyTicketsPage = lazy(() =>
  import('./pages/MyTicketsPage').then((m) => ({ default: m.MyTicketsPage })),
);
const OperatorWorkspacePage = lazy(() =>
  import('./pages/OperatorWorkspacePage').then((m) => ({ default: m.OperatorWorkspacePage })),
);
const PlatformAdminPage = lazy(() =>
  import('./pages/PlatformAdminPage').then((m) => ({ default: m.PlatformAdminPage })),
);
const PublicDisplayBoardPage = lazy(() =>
  import('./pages/PublicDisplayBoardPage').then((m) => ({ default: m.PublicDisplayBoardPage })),
);
const KioskPage = lazy(() => import('./pages/KioskPage').then((m) => ({ default: m.KioskPage })));
const RecoveryPage = lazy(() =>
  import('./pages/RecoveryPage').then((m) => ({ default: m.RecoveryPage })),
);
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);

const OrgOverviewPage = lazy(() =>
  import('./pages/org/OrgOverviewPage').then((m) => ({ default: m.OrgOverviewPage })),
);
const OnboardingPage = lazy(() =>
  import('./pages/org/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const LiveQueuesPage = lazy(() =>
  import('./pages/org/LiveQueuesPage').then((m) => ({ default: m.LiveQueuesPage })),
);
const AppointmentsPage = lazy(() =>
  import('./pages/org/AppointmentsPage').then((m) => ({ default: m.AppointmentsPage })),
);
const DisplayBoardsPage = lazy(() =>
  import('./pages/org/DisplayBoardsPage').then((m) => ({ default: m.DisplayBoardsPage })),
);
const BranchesPage = lazy(() =>
  import('./pages/org/BranchesPage').then((m) => ({ default: m.BranchesPage })),
);
const ServicesPage = lazy(() =>
  import('./pages/org/ServicesPage').then((m) => ({ default: m.ServicesPage })),
);
const CountersPage = lazy(() =>
  import('./pages/org/CountersPage').then((m) => ({ default: m.CountersPage })),
);
const TeamPage = lazy(() => import('./pages/org/TeamPage').then((m) => ({ default: m.TeamPage })));
const StaffPage = lazy(() =>
  import('./pages/org/StaffPage').then((m) => ({ default: m.StaffPage })),
);
const AuditLogsPage = lazy(() =>
  import('./pages/org/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/org/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiClientError && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 2;
      },
    },
  },
});

function RouteLoadingFallback() {
  return (
    <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
      Loading view...
    </div>
  );
}

function LegacyBranchRouteCompat({ children }: { children: ReactNode }) {
  const { organizationId, branchId } = useParams();
  const { setActiveOrgId, setActiveBranchId } = useWorkspace();

  useEffect(() => {
    if (organizationId) setActiveOrgId(organizationId);
    if (branchId) setActiveBranchId(branchId);
  }, [organizationId, branchId, setActiveOrgId, setActiveBranchId]);

  return <>{children}</>;
}

const TicketTrackerPage = lazy(() =>
  import('./pages/TicketTrackerPage').then((m) => ({ default: m.TicketTrackerPage })),
);

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                {/* Public & Customer */}
                <Route
                  path="/"
                  element={
                    <PublicLayout>
                      <MarketingLandingPage />
                    </PublicLayout>
                  }
                />
                <Route
                  path="/directory"
                  element={
                    <PublicLayout>
                      <HomePage />
                    </PublicLayout>
                  }
                />
                <Route
                  path="/business/:orgSlug"
                  element={
                    <PublicLayout>
                      <BusinessPortalPage />
                    </PublicLayout>
                  }
                />
                <Route
                  path="/b/:slug"
                  element={
                    <CustomerLayout backTo="/directory" backLabel="All locations">
                      <BranchDirectoryPage />
                    </CustomerLayout>
                  }
                />
                <Route
                  path="/b/:slug/service/:serviceSlug"
                  element={
                    <CustomerLayout backTo="/directory" backLabel="All locations">
                      <ServiceCheckInPage />
                    </CustomerLayout>
                  }
                />
                <Route
                  path="/t/:ticketId"
                  element={
                    <CustomerLayout>
                      <TicketTrackerPage />
                    </CustomerLayout>
                  }
                />
                <Route
                  path="/my-tickets"
                  element={
                    <CustomerLayout>
                      <MyTicketsPage />
                    </CustomerLayout>
                  }
                />
                <Route
                  path="/display/:slug"
                  element={
                    <PublicDisplayLayout>
                      <PublicDisplayBoardPage />
                    </PublicDisplayLayout>
                  }
                />
                <Route
                  path="/kiosk/:slug"
                  element={
                    <PublicDisplayLayout label="QueueFlow Self Check-In Kiosk">
                      <KioskPage />
                    </PublicDisplayLayout>
                  }
                />

                {/* Auth */}
                <Route
                  path="/login"
                  element={
                    <AuthLayout>
                      <LoginPage />
                    </AuthLayout>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <AuthLayout>
                      <RegisterPage />
                    </AuthLayout>
                  }
                />
                <Route
                  path="/recovery"
                  element={
                    <AuthLayout>
                      <RecoveryPage />
                    </AuthLayout>
                  }
                />
                <Route
                  path="/invitations/accept"
                  element={
                    <AuthLayout>
                      <AcceptInvitationPage />
                    </AuthLayout>
                  }
                />

                {/* Operator Desk */}
                <Route
                  path="/operator"
                  element={
                    <OperatorLayout>
                      <OperatorWorkspacePage />
                    </OperatorLayout>
                  }
                />

                {/* Organization Workspace */}
                <Route
                  path="/org"
                  element={
                    <OrganizationLayout>
                      <OrgOverviewPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/onboarding"
                  element={
                    <OrganizationLayout allowNoOrg>
                      <OnboardingPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/queues"
                  element={
                    <OrganizationLayout>
                      <LiveQueuesPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/appointments"
                  element={
                    <OrganizationLayout>
                      <AppointmentsPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/displays"
                  element={
                    <OrganizationLayout>
                      <DisplayBoardsPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/branches"
                  element={
                    <OrganizationLayout>
                      <BranchesPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/services"
                  element={
                    <OrganizationLayout>
                      <ServicesPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/counters"
                  element={
                    <OrganizationLayout>
                      <CountersPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/staff"
                  element={
                    <OrganizationLayout>
                      <StaffPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/team"
                  element={
                    <OrganizationLayout>
                      <TeamPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/analytics"
                  element={
                    <OrganizationLayout>
                      <AnalyticsPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/audit"
                  element={
                    <OrganizationLayout>
                      <AuditLogsPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/settings"
                  element={
                    <OrganizationLayout>
                      <SettingsPage />
                    </OrganizationLayout>
                  }
                />

                {/* Legacy compatibility routes */}
                <Route
                  path="/analytics"
                  element={
                    <OrganizationLayout>
                      <AnalyticsPage />
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/:organizationId/branches/:branchId"
                  element={
                    <OrganizationLayout>
                      <LegacyBranchRouteCompat>
                        <OrgOverviewPage />
                      </LegacyBranchRouteCompat>
                    </OrganizationLayout>
                  }
                />
                <Route
                  path="/org/:organizationId/team"
                  element={
                    <OrganizationLayout>
                      <TeamPage />
                    </OrganizationLayout>
                  }
                />

                {/* Platform Admin */}
                <Route
                  path="/admin"
                  element={
                    <PlatformAdminLayout>
                      <PlatformAdminPage />
                    </PlatformAdminLayout>
                  }
                />

                <Route
                  path="*"
                  element={
                    <PublicLayout>
                      <HomePage />
                    </PublicLayout>
                  }
                />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </WorkspaceProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
