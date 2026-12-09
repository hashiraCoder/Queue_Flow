import { ArrowLeft, ExternalLink, LogOut, MonitorPlay } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';
import { Badge, EmptyState } from '../components/ui';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useAuth } from '../hooks/useAuth';
import { formatRoleLabel } from '../lib/format';

export function OperatorLayout({ children }: { children: ReactNode }) {
  const { auth, isLoading: authLoading, logout, isLoggingOut } = useAuth();
  const { activeOrg, activeBranch, activeRole, canOperateDesk } = useWorkspace();
  const isStaffUser = Boolean(auth?.authenticated && auth.actorType === 'user' && auth.user);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--qf-bg)] text-[var(--qf-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--qf-border)] bg-[var(--qf-sidebar)]">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/org"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 py-1 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Console</span>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#4F46E5] text-xs font-bold text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
                <MonitorPlay className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight">Counter Desk</p>
                {(activeOrg || activeBranch) && (
                  <p className="truncate text-[11px] text-[var(--qf-text-muted)]">
                    {activeOrg?.name}
                    {activeBranch ? ` · ${activeBranch.name}` : ''}
                  </p>
                )}
              </div>
            </div>
            {activeRole && (
              <Badge tone="accent" className="hidden md:inline-flex">
                {formatRoleLabel(activeRole)}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="hidden items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)] md:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Customer view</span>
            </Link>
            <ThemeToggle variant="icon" className="h-8 w-8" />
            {auth?.user && (
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => void logout()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-6">
        {authLoading ? (
          <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
            Loading counter workspace...
          </div>
        ) : !isStaffUser ? (
          <EmptyState
            icon={MonitorPlay}
            title="Operator sign-in required"
            description="Sign in with a counter operator, branch manager, or organization owner account to operate a desk."
            action={
              <Link
                to="/login"
                className="inline-flex h-9 items-center rounded-lg bg-[#4F46E5] px-4 text-sm font-medium text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
              >
                Sign in
              </Link>
            }
          />
        ) : !canOperateDesk ? (
          <EmptyState
            icon={MonitorPlay}
            title="No desk permissions found"
            description="Your account does not belong to an active staff organization yet."
            action={
              <Link
                to="/org/onboarding"
                className="inline-flex h-9 items-center rounded-lg bg-[#4F46E5] px-4 text-sm font-medium text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
              >
                Set up workspace
              </Link>
            }
          />
        ) : (
          children
        )}
      </main>
    </div>
  );
}
