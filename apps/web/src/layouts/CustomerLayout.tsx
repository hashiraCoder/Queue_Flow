import { ArrowLeft, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../hooks/useAuth';

export function CustomerLayout({
  children,
  backTo = '/directory',
  backLabel = 'All locations',
}: {
  children: ReactNode;
  backTo?: string;
  backLabel?: string;
}) {
  const { auth } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-[var(--qf-bg)] text-[var(--qf-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--qf-border)] bg-[var(--qf-surface)]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to={backTo}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backLabel}</span>
            </Link>
            <span className="h-4 w-px bg-[var(--qf-border)]" aria-hidden="true" />
            <Link to="/" className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#4F46E5] text-[11px] font-bold text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
                QF
              </span>
              <span className="text-sm font-semibold">QueueFlow</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/my-tickets"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 py-1 text-xs font-medium text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]"
            >
              <Ticket className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
              <span>My Tickets</span>
            </Link>
            {auth?.actorType === 'guest' && (
              <span className="hidden rounded-full bg-[var(--qf-surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--qf-text-muted)] sm:inline-flex">
                Guest pass
              </span>
            )}
            <ThemeToggle variant="icon" className="h-8 w-8" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 sm:px-6 sm:py-7">{children}</main>
    </div>
  );
}
