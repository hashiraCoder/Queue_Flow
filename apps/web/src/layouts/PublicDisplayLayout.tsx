import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';

export function PublicDisplayLayout({
  children,
  label = 'QueueFlow Lobby Display',
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <div className="min-h-screen bg-[var(--qf-bg)] text-[var(--qf-text)]">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between px-4 pt-4 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#4F46E5] text-[10px] font-bold text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
            QF
          </span>
          <span>{label}</span>
        </Link>
        <ThemeToggle variant="icon" className="h-8 w-8" />
      </div>
      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">{children}</main>
    </div>
  );
}
