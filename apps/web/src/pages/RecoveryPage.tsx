import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldAlert } from 'lucide-react';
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
import { ApiClientError, recoverAccount } from '../lib/api-client';

const recoverySchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  recoveryCode: z.string().trim().min(4, 'Recovery code is required'),
  newPassword: z.string().min(10, 'New password must be at least 10 characters'),
});

type RecoveryValues = z.infer<typeof recoverySchema>;

export function RecoveryPage() {
  const navigate = useNavigate();
  const { refreshAuth } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RecoveryValues>({
    resolver: zodResolver(recoverySchema),
  });

  async function onSubmit(values: RecoveryValues) {
    setServerError(null);
    try {
      await recoverAccount(values);
      await refreshAuth();
      navigate('/org');
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to recover account');
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-[var(--qf-accent)]" />
            <span>Recover account access</span>
          </CardTitle>
          <CardDescription>
            Enter one of your single-use recovery codes to set a new password immediately.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {serverError && <AlertBanner tone="critical" message={serverError} />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div>
            <label htmlFor="rec-identifier" className="mb-1 block text-xs font-medium">
              Username or email
            </label>
            <input
              id="rec-identifier"
              type="text"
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
            <label htmlFor="recoveryCode" className="mb-1 block text-xs font-medium">
              One-time recovery code
            </label>
            <input
              id="recoveryCode"
              type="text"
              {...register('recoveryCode')}
              className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm"
            />
            {errors.recoveryCode && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {errors.recoveryCode.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="newPassword" className="mb-1 block text-xs font-medium">
              New password
            </label>
            <input
              id="newPassword"
              type="password"
              {...register('newPassword')}
              className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
            />
            {errors.newPassword && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {errors.newPassword.message}
              </p>
            )}
          </div>

          <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
            Reset password &amp; sign in
          </Button>
        </form>

        <div className="border-t border-[var(--qf-border)] pt-3 text-center text-xs">
          <Link to="/login" className="font-medium text-[var(--qf-accent)] hover:underline">
            Back to sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
