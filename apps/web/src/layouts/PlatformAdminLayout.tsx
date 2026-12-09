import { Building2, ExternalLink, LogOut, Shield } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';
import { Badge, EmptyState } from '../components/ui';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useAuth } from '../hooks/useAuth';

export function PlatformAdminLayout({ children }: { children: ReactNode }) {
  const { auth, isLoading, logout, isLoggingOut } = useAuth();
  const { isSuperAdmin } = useWorkspace();

  return (
    <div className="flex min-h-screen flex-col bg-[var(--qf-bg)] text-[var(--qf-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--qf-border)] bg-[var(--qf-sidebar)]">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/admin" className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#4F46E5] text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
                <Shield className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold">Platform Console</span>
            </Link>
            <Badge tone="accent">Super Admin</Badge>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/org"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Workspaces</span>
            </Link>
            <Link
              to="/"
              className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)] sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Directory</span>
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

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {isLoading ? (
          <div className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-8 text-center text-sm text-[var(--qf-text-muted)]">
            Checking platform authorization...
          </div>
        ) : !isSuperAdmin ? (
          <EmptyState
            icon={Shield}
            title="Platform administration restricted"
            description="Only platform administrators can inspect platform health and tenant summaries."
            action={
              <Link
                to="/org"
                className="inline-flex h-9 items-center rounded-lg bg-[#4F46E5] px-4 text-sm font-medium text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
              >
                Go to organization workspace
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
