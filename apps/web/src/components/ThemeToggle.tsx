import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { cn } from '../lib/utils';

export function ThemeToggle({
  variant = 'compact',
  className,
}: {
  variant?: 'compact' | 'icon' | 'menu';
  className?: string;
}) {
  const { isDark, toggleTheme } = useTheme();

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] text-[var(--qf-text-muted)] transition-colors hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]',
          className,
        )}
      >
        {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
      </button>
    );
  }

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        className={cn(
          'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm font-medium text-[var(--qf-text-muted)] transition-colors hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]',
          className,
        )}
      >
        <span className="flex items-center gap-2.5">
          {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
        </span>
        <span className="rounded bg-[var(--qf-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--qf-text-muted)]">
          {isDark ? 'Dark' : 'Light'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--qf-text-muted)] transition-colors hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]',
        className,
      )}
    >
      {isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span>Light</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5" />
          <span>Dark</span>
        </>
      )}
    </button>
  );
}
