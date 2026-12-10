import { zodResolver } from '@hookform/resolvers/zod';
import { ROLES } from '@queueflow/shared-types';
import { ArrowRight, KeyRound, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
import { ApiClientError, loginAccount, startGuestSession } from '../lib/api-client';

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { auth, refreshAuth } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [guestLabel, setGuestLabel] = useState('');
  const [guestPending, setGuestPending] = useState(false);

  const nextParam = searchParams.get('next');
  const safeNext =
    nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(values: LoginValues) {
    setServerError(null);
    try {
      const res = await loginAccount(values);
      const refreshed = await refreshAuth();
      if (!refreshed.authenticated) {
        setServerError(
          'Sign-in succeeded, but your browser blocked the session cookie across domains. Enable third-party cookies or deploy behind the same-origin /api proxy.',
        );
        return;
      }
      if (safeNext) {
        navigate(safeNext);
        return;
      }
      const user = res.user;
      if (user?.platformRole === ROLES.PLATFORM_SUPER_ADMIN) {
        navigate('/admin');
      } else if (user?.memberships && user.memberships.length > 0) {
        const onlyOperator = user.memberships.every((m) => m.role === ROLES.COUNTER_OPERATOR);
        navigate(onlyOperator ? '/operator' : '/org');
      } else {
        navigate('/org/onboarding');
      }
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to sign in');
    }
  }

  async function handleGuestJoin() {
    setServerError(null);
    setGuestPending(true);
    try {
      await startGuestSession(guestLabel.trim() || undefined);
      const refreshed = await refreshAuth();
      if (!refreshed.authenticated) {
        setServerError(
          'Guest pass created, but your browser blocked the session cookie across domains.',
        );
        return;
      }
      navigate(safeNext ?? '/directory');
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Unable to start visitor session',
      );
    } finally {
      setGuestPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-[var(--qf-accent)]" />
              <span>Sign in to QueueFlow</span>
            </CardTitle>
            <CardDescription>
              Access your organization workspace, counter desk, or saved tickets.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {serverError && <AlertBanner tone="critical" message={serverError} />}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <div>
              <label htmlFor="identifier" className="mb-1 block text-xs font-medium">
                Username or email
              </label>
              <input
                id="identifier"
                type="text"
                autoComplete="username"
                {...register('identifier')}
                className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
              />
              {errors.identifier && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {errors.identifier.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-xs font-medium">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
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
              <span>{isSubmitting ? 'Signing in...' : 'Sign in'}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {auth?.googleOidcEnabled && (
            <p className="border-t border-[var(--qf-border)] pt-3 text-xs text-[var(--qf-text-muted)]">
              Google single sign-on is enabled for this workspace.
            </p>
          )}

          <div className="flex items-center justify-between border-t border-[var(--qf-border)] pt-3 text-xs">
            <Link to="/register" className="font-medium text-[var(--qf-accent)] hover:underline">
              Create account
            </Link>
            <Link to="/recovery" className="font-medium text-[var(--qf-accent)] hover:underline">
              Use recovery code
            </Link>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--qf-text)]">
              Joining a queue in person?
            </p>
            <span className="text-[11px] text-[var(--qf-text-muted)]">No account needed</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={64}
              value={guestLabel}
              onChange={(e) => setGuestLabel(e.target.value)}
              placeholder="Optional name label (e.g. Visitor)"
              className="h-9 flex-1 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              loading={guestPending}
              onClick={() => void handleGuestJoin()}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Guest pass</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
