import { ROLES } from '@queueflow/shared-types';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  Monitor,
  MonitorPlay,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';
import { Badge, EmptyState } from '../components/ui';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useAuth } from '../hooks/useAuth';
import { formatRoleLabel } from '../lib/format';
import { cn } from '../lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export function OrganizationLayout({
  children,
  allowNoOrg = false,
}: {
  children: ReactNode;
  allowNoOrg?: boolean;
}) {
  const location = useLocation();
  const { auth, isLoading: authLoading, logout, isLoggingOut } = useAuth();
  const {
    organizations,
    activeOrg,
    activeIndustry,
    activeRole,
    isSuperAdmin,
    canManageOrg,
    canAdministerOrg,
    branches,
    activeBranch,
    setActiveOrgId,
    setActiveBranchId,
    isLoadingOrgs,
  } = useWorkspace();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('queueflow_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem('queueflow_sidebar_collapsed', String(collapsed));
    } catch {
      // Ignore storage error
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const isSignedInStaff = Boolean(auth?.authenticated && auth.actorType === 'user' && auth.user);

  const navGroups: NavGroup[] = [
    {
      label: 'Operations',
      items: [
        { to: '/org', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/org/queues', label: 'Live queues', icon: Activity },
        { to: '/org/appointments', label: 'Appointments', icon: CalendarCheck },
        { to: '/operator', label: 'Counter desk', icon: MonitorPlay },
        { to: '/org/displays', label: 'Display boards', icon: Monitor },
      ],
    },
    ...(canManageOrg
      ? [
          {
            label: 'Management',
            items: [
              { to: '/org/branches', label: 'Branches', icon: MapPin },
              { to: '/org/services', label: 'Services', icon: Layers },
              { to: '/org/counters', label: 'Counters', icon: ListChecks },
              {
                to: '/org/staff',
                label: activeIndustry.terminology.staffLabelPlural,
                icon: UserCheck,
              },
              ...(canAdministerOrg
                ? [{ to: '/org/team', label: 'Team & invitations', icon: Users }]
                : []),
            ],
          },
          {
            label: 'Insights',
            items: [
              { to: '/org/analytics', label: 'Analytics', icon: BarChart3 },
              ...(canAdministerOrg
                ? [{ to: '/org/audit', label: 'Audit logs', icon: ClipboardList }]
                : []),
            ],
          },
        ]
      : []),
    {
      label: 'Preferences',
      items: [
        ...(canManageOrg ? [{ to: '/org/settings', label: 'Settings', icon: Settings }] : []),
        { to: '/', label: 'Switch to customer view', icon: ExternalLink },
      ],
    },
  ];

  const renderSidebarContent = (isDrawer: boolean) => {
    const showLabels = isDrawer || !collapsed;
    return (
      <div className="flex h-full flex-col">
        <div className="flex h-14 items-center justify-between border-b border-[var(--qf-border)] px-3.5">
          <Link to="/org" className="flex items-center gap-2.5 overflow-hidden">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4F46E5] text-xs font-bold text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
              QF
            </span>
            {showLabels && (
              <span className="truncate text-sm font-semibold tracking-tight text-[var(--qf-text)]">
                QueueFlow
              </span>
            )}
          </Link>
          {isDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-lg p-1.5 text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden rounded-lg p-1.5 text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)] lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Workspace Context Switcher */}
        {showLabels && organizations.length > 0 && (
          <div className="space-y-2.5 border-b border-[var(--qf-border)] p-3">
            <div>
              <label
                htmlFor={isDrawer ? 'drawer-org-select' : 'sidebar-org-select'}
                className="mb-1 block text-[11px] font-medium text-[var(--qf-text-muted)]"
              >
                Organization
              </label>
              <select
                id={isDrawer ? 'drawer-org-select' : 'sidebar-org-select'}
                value={activeOrg?.id ?? ''}
                onChange={(e) => setActiveOrgId(e.target.value)}
                className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text)]"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </div>

            {branches.length > 0 && (
              <div>
                <label
                  htmlFor={isDrawer ? 'drawer-branch-select' : 'sidebar-branch-select'}
                  className="mb-1 block text-[11px] font-medium text-[var(--qf-text-muted)]"
                >
                  Active branch
                </label>
                <select
                  id={isDrawer ? 'drawer-branch-select' : 'sidebar-branch-select'}
                  value={activeBranch?.id ?? ''}
                  disabled={Boolean(
                    activeOrg?.branchId && activeOrg.role !== ROLES.ORGANIZATION_OWNER,
                  )}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text)] disabled:opacity-70"
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeRole && (
              <div className="flex items-center justify-between pt-0.5 text-[11px]">
                <span className="text-[var(--qf-text-muted)]">Mode / Role</span>
                <div className="flex items-center gap-1">
                  <Badge tone="neutral">{activeIndustry.displayName}</Badge>
                  <Badge tone="accent">{formatRoleLabel(activeRole)}</Badge>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navigation Links */}
        <nav
          aria-label="Workspace navigation"
          className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
        >
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {showLabels && (
                <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--qf-text-muted)]">
                  {group.label}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => isDrawer && setMobileOpen(false)}
                    title={!showLabels ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                        !showLabels && 'justify-center px-2',
                        isActive
                          ? 'bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                          : 'text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {showLabels && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {showLabels && (
          <div className="border-t border-[var(--qf-border)] p-3">
            <Link
              to="/org/onboarding"
              onClick={() => isDrawer && setMobileOpen(false)}
              className="flex items-center gap-2 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-2 text-xs font-medium text-[var(--qf-text)] transition-colors hover:bg-[var(--qf-surface-subtle)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
              <span>Setup checklist</span>
            </Link>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[var(--qf-bg)] text-[var(--qf-text)]">
      {/* Desktop Sidebar */}
      {isSignedInStaff && (
        <aside
          className={cn(
            'sticky top-0 hidden h-screen shrink-0 border-r border-[var(--qf-border)] bg-[var(--qf-sidebar)] transition-[width] duration-200 lg:block',
            collapsed ? 'w-[68px]' : 'w-64',
          )}
        >
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Mobile Drawer */}
      {isSignedInStaff && mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--qf-border)] bg-[var(--qf-sidebar)] shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[var(--qf-border)] bg-[var(--qf-surface)]/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] text-[var(--qf-text)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <Building2 className="hidden h-4 w-4 shrink-0 text-[var(--qf-accent)] sm:block" />
              <span className="truncate font-semibold text-[var(--qf-text)]">
                {activeOrg ? activeOrg.name : 'Organization Workspace'}
              </span>
              {activeBranch && (
                <>
                  <span className="text-[var(--qf-text-muted)]">/</span>
                  <span className="truncate text-xs font-medium text-[var(--qf-text-muted)] sm:text-sm">
                    {activeBranch.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSuperAdmin && (
              <Link
                to="/admin"
                className="hidden items-center gap-1.5 rounded-lg border border-[var(--qf-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)] sm:inline-flex"
              >
                <Shield className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                <span>Platform</span>
              </Link>
            )}
            <ThemeToggle variant="icon" className="h-8 w-8" />
            {auth?.user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                >
                  <span className="max-w-[110px] truncate">{auth.user.displayName}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--qf-text-muted)]" />
                </button>
                {accountMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setAccountMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="absolute right-0 z-20 mt-1.5 w-56 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-1.5 shadow-lg">
                      <div className="border-b border-[var(--qf-border)] px-2.5 py-2">
                        <p className="truncate text-xs font-semibold text-[var(--qf-text)]">
                          {auth.user.displayName}
                        </p>
                        <p className="truncate text-[11px] text-[var(--qf-text-muted)]">
                          @{auth.user.username}
                          {activeRole ? ` · ${formatRoleLabel(activeRole)}` : ''}
                        </p>
                      </div>
                      <div className="py-1">
                        <ThemeToggle variant="menu" />
                        <Link
                          to="/org/onboarding"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]"
                        >
                          <Sparkles className="h-4 w-4" />
                          <span>Guided setup</span>
                        </Link>
                        <Link
                          to="/"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]"
                        >
                          <ExternalLink className="h-4 w-4" />
                          <span>Customer view</span>
                        </Link>
                      </div>
                      <div className="border-t border-[var(--qf-border)] pt-1">
                        <button
                          type="button"
                          disabled={isLoggingOut}
                          onClick={() => {
                            setAccountMenuOpen(false);
                            void logout();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                        >
                          <LogOut className="h-4 w-4" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {authLoading || isLoadingOrgs ? (
            <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
              Loading workspace...
            </div>
          ) : !isSignedInStaff ? (
            <EmptyState
              icon={Building2}
              title="Staff sign-in required"
              description="Sign in with a staff, manager, or owner account to access organization operations."
              action={
                <Link
                  to={`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
                  className="inline-flex h-9 items-center rounded-lg bg-[#4F46E5] px-4 text-sm font-medium text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
                >
                  Sign in to continue
                </Link>
              }
            />
          ) : organizations.length === 0 && !allowNoOrg ? (
            <EmptyState
              icon={Sparkles}
              title="No organization workspace yet"
              description="Create your first organization and branch using our step-by-step setup wizard, or ask your team owner for an invitation link."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link
                    to="/org/onboarding"
                    className="inline-flex h-9 items-center rounded-lg bg-[#4F46E5] px-4 text-sm font-medium text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
                  >
                    Start guided setup
                  </Link>
                  <Link
                    to="/"
                    className="inline-flex h-9 items-center rounded-lg border border-[var(--qf-border)] px-4 text-sm font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                  >
                    Browse public locations
                  </Link>
                </div>
              }
            />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
