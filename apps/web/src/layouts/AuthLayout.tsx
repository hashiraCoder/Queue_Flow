import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--qf-bg)] text-[var(--qf-text)]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link
          to="/directory"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to directory</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle variant="icon" />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4">
        <div className="w-full max-w-md space-y-5">
          <div className="flex items-center justify-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4F46E5] text-sm font-bold text-white dark:bg-[#818CF8] dark:text-[#0B1120]">
              QF
            </span>
            <span className="text-lg font-semibold tracking-tight">QueueFlow</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
