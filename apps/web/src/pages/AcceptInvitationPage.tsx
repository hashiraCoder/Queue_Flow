import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
import { acceptInvitation, ApiClientError } from '../lib/api-client';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { auth, refreshAuth } = useAuth();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptedOrg, setAcceptedOrg] = useState<string | null>(null);

  const acceptMutation = useMutation({
    mutationFn: () => acceptInvitation(token.trim()),
    onSuccess: async (res) => {
      setErrorMsg(null);
      await refreshAuth();
      setAcceptedOrg(res.membership.organizationName);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to accept invitation');
    },
  });

  const isSignedInUser = Boolean(auth?.authenticated && auth.actorType === 'user');

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <MailCheck className="h-4 w-4 text-[var(--qf-accent)]" />
            <span>Accept team invitation</span>
          </CardTitle>
          <CardDescription>
            Join an organization workspace using your single-use invite token.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {errorMsg && <AlertBanner tone="critical" message={errorMsg} />}

        {acceptedOrg ? (
          <div className="space-y-4">
            <AlertBanner
              tone="success"
              title={`Joined ${acceptedOrg}`}
              message="Your team membership is now active."
            />
            <Button onClick={() => navigate('/org')} className="w-full">
              <CheckCircle2 className="h-4 w-4" />
              <span>Open workspace</span>
            </Button>
          </div>
        ) : !isSignedInUser ? (
          <div className="space-y-3">
            <AlertBanner
              tone="info"
              message="Sign in or create an account first, then return to accept this invitation."
            />
            <div className="flex gap-2">
              <Link
                to="/login"
                className="inline-flex h-10 flex-1 items-center justify-center rounded-lg bg-[var(--qf-accent)] text-sm font-medium text-[var(--qf-accent-fg)] hover:bg-[var(--qf-accent-hover)]"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-[var(--qf-border)] text-sm font-medium text-[var(--qf-text)]"
              >
                Create account
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              acceptMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <div>
              <label htmlFor="invite-token" className="mb-1 block text-xs font-medium">
                Invitation token
              </label>
              <input
                id="invite-token"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste invitation token..."
                className="h-10 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 font-mono text-sm"
              />
            </div>
            <Button type="submit" size="lg" loading={acceptMutation.isPending} className="w-full">
              Accept invitation
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
