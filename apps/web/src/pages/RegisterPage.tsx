import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Copy, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import {
  AlertBanner,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { ApiClientError, registerAccount } from '../lib/api-client';

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(40, 'At most 40 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Letters, numbers, underscores, dots, or hyphens only'),
  displayName: z.string().trim().min(2, 'Display name is required').max(80),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  password: z.string().min(10, 'Password must be at least 10 characters'),
});

type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const { refreshAuth } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
  });

  async function onSubmit(values: RegisterValues) {
    setServerError(null);
    try {
      const res = await registerAccount({
        username: values.username,
        displayName: values.displayName,
        email: values.email || undefined,
        password: values.password,
      });
      const refreshed = await refreshAuth();
      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setRecoveryCodes(res.recoveryCodes);
        if (!refreshed.authenticated) {
          setServerError(
            'Account created, but your browser blocked the session cookie across domains. Save your recovery codes, then allow cookies or use the same-origin /api proxy to sign in.',
          );
        }
      } else if (!refreshed.authenticated) {
        setServerError(
          'Account created, but your browser blocked the session cookie across domains.',
        );
      } else {
        navigate('/org/onboarding');
      }
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to create account');
    }
  }

  if (recoveryCodes) {
    return (
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Save your recovery codes</CardTitle>
            <CardDescription>
              Store these one-time codes safely. You can use any code to reset your password if
              locked out.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-4 font-mono text-xs">
            {recoveryCodes.map((code) => (
              <span key={code}>{code}</span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(recoveryCodes.join('\n'));
                setCopiedCodes(true);
              }}
            >
              {copiedCodes ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>{copiedCodes ? 'Copied codes' : 'Copy all codes'}</span>
            </Button>
            <Button onClick={() => navigate('/org/onboarding')} className="flex-1">
              Continue to setup
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4 text-[var(--qf-accent)]" />
            <span>Create your account</span>
          </CardTitle>
          <CardDescription>
            Set up an organization workspace or join an invited team.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {serverError && <AlertBanner tone="critical" message={serverError} />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div>
            <label htmlFor="displayName" className="mb-1 block text-xs font-medium">
              Full or display name
            </label>
            <input
              id="displayName"
              type="text"
              {...register('displayName')}
              placeholder="Alex Rivera"
              className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
            {errors.displayName && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {errors.displayName.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="username" className="mb-1 block text-xs font-medium">
              Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              {...register('username')}
              placeholder="alex.rivera"
              className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
            {errors.username && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {errors.username.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="email" className="mb-1 block text-xs font-medium">
              Email (optional)
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              {...register('email')}
              placeholder="alex@example.com"
              className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-password" className="mb-1 block text-xs font-medium">
              Password (minimum 10 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              {...register('password')}
              className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {errors.password.message}
              </p>
            )}
          </div>

          <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
            Create account
          </Button>
        </form>

        <div className="border-t border-[var(--qf-border)] pt-3 text-center text-xs text-[var(--qf-text-muted)]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[var(--qf-accent)] hover:underline">
            Sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
