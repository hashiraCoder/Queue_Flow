import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#4F46E5] text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120] dark:hover:bg-[#6366F1] dark:hover:text-white shadow-xs',
  secondary:
    'bg-[var(--qf-surface-subtle)] text-[var(--qf-text)] hover:bg-slate-200 dark:hover:bg-[#233249] border border-[var(--qf-border)]',
  outline:
    'border border-[var(--qf-border)] bg-[var(--qf-surface)] text-[var(--qf-text)] hover:bg-[var(--qf-surface-subtle)]',
  ghost:
    'bg-transparent text-[var(--qf-text-muted)] hover:bg-[var(--qf-surface-subtle)] hover:text-[var(--qf-text)]',
  danger:
    'bg-red-600 text-white hover:bg-red-700 dark:bg-red-500/90 dark:hover:bg-red-500 shadow-xs',
  success:
    'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500/90 dark:hover:bg-emerald-500 shadow-xs',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-sm rounded-lg gap-2',
  lg: 'h-11 px-5 text-sm rounded-[10px] gap-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}
