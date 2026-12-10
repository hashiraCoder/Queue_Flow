import { ROLES } from '@queueflow/shared-types';
import { Building2, LogIn, LogOut, MonitorPlay, Shield, Ticket, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../contexts/WorkspaceContext';

export function PublicLayout({ children }: { children: ReactNode }) {
  const { auth, logout, isLoggingOut } = useAuth();
  const { activeOrg, isSuperAdmin, canOperateDesk } = useWorkspace();
  const isSignedIn = Boolean(auth?.authenticated && auth.actorType === 'user');
  const isSuperAdminOnly = auth?.user?.platformRole === ROLES.PLATFORM_SUPER_ADMIN;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--qf-bg)] text-[var(--qf-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--qf-border)] bg-[var(--qf-surface)]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F46E5] text-sm font-bold text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
                QF
              </span>
              <span className="text-base font-semibold tracking-tight">QueueFlow</span>
            </Link>
            <nav aria-label="Public navigation" className="hidden items-center gap-1 sm:flex">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                      : 'text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]'
                  }`
                }
              >
                Overview
              </NavLink>
              <NavLink
                to="/directory"
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                      : 'text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]'
                  }`
                }
              >
                Locations
              </NavLink>
              <NavLink
                to="/my-tickets"
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]'
                      : 'text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]'
                  }`
                }
              >
                My Tickets
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />

            {(isSuperAdmin || isSuperAdminOnly) && (
              <Link
                to="/admin"
                className="hidden items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)] md:inline-flex"
              >
                <Shield className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                <span>Platform</span>
              </Link>
            )}

            {isSignedIn &&
              (activeOrg || canOperateDesk ? (
                <Link
                  to={activeOrg?.role === ROLES.COUNTER_OPERATOR ? '/operator' : '/org'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                >
                  {activeOrg?.role === ROLES.COUNTER_OPERATOR ? (
                    <>
                      <MonitorPlay className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                      <span>Operator Desk</span>
                    </>
                  ) : (
                    <>
                      <Building2 className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                      <span>Workspace</span>
                    </>
                  )}
                </Link>
              ) : (
                <Link
                  to="/org/onboarding"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                >
                  <Building2 className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
                  <span>Set up organization</span>
                </Link>
              ))}

            {isSignedIn && auth?.user ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/my-tickets"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--qf-surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text)] sm:hidden"
                >
                  <Ticket className="h-3.5 w-3.5" />
                </Link>
                <span className="hidden items-center gap-1.5 rounded-lg bg-[var(--qf-surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text-muted)] md:inline-flex">
                  <User className="h-3.5 w-3.5" />
                  <span>{auth.user.displayName}</span>
                </span>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => void logout()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)] disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign in</span>
                </Link>
                <Link
                  to="/register"
                  className="hidden h-9 items-center rounded-lg bg-[#4F46E5] px-3.5 text-xs font-semibold text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120] dark:hover:bg-[#6366F1] sm:inline-flex"
                >
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>

      <footer className="border-t border-[var(--qf-border)] bg-[var(--qf-surface)] py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 text-xs text-[var(--qf-text-muted)] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>QueueFlow — Calm, predictable walk-in &amp; appointment service flow.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/directory" className="hover:text-[var(--qf-text)]">
              Service Directory
            </Link>
            <Link to="/my-tickets" className="hover:text-[var(--qf-text)]">
              My Tickets
            </Link>
            <Link to="/org/onboarding" className="hover:text-[var(--qf-text)]">
              Set up an organization
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
