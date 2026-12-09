import { ROLES, type Role } from '@queueflow/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, MailPlus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  DataTable,
  EmptyState,
  PageHeader,
} from '../../components/ui';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import {
  adminRecoverUser,
  issueOrganizationInvitation,
  listBranches,
  listOrganizationInvitations,
  listOrganizationMembers,
  revokeOrganizationInvitation,
  updateOrganizationMember,
} from '../../lib/api-client';
import { formatRoleLabel, formatShortDate } from '../../lib/format';

export function TeamPage() {
  const { organizationId: routeOrgId } = useParams();
  const queryClient = useQueryClient();
  const { activeOrgId, canAdministerOrg } = useWorkspace();
  const organizationId = routeOrgId ?? activeOrgId ?? '';

  const [role, setRole] = useState<'ORGANIZATION_OWNER' | 'BRANCH_MANAGER' | 'COUNTER_OPERATOR'>(
    ROLES.COUNTER_OPERATOR,
  );
  const [branchId, setBranchId] = useState('');
  const [intendedUsername, setIntendedUsername] = useState('');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [recoverTargetUserId, setRecoverTargetUserId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [revokeTargetId, setRevokeTargetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'critical';
    message: string;
  } | null>(null);

  const membersQuery = useQuery({
    queryKey: ['org-members', organizationId],
    queryFn: () => listOrganizationMembers(organizationId),
    enabled: Boolean(organizationId),
  });
  const invitationsQuery = useQuery({
    queryKey: ['org-invitations', organizationId],
    queryFn: () => listOrganizationInvitations(organizationId),
    enabled: Boolean(organizationId),
  });
  const branchesQuery = useQuery({
    queryKey: ['branches', organizationId],
    queryFn: () => listBranches(organizationId),
    enabled: Boolean(organizationId),
  });

  const issueMutation = useMutation({
    mutationFn: () =>
      issueOrganizationInvitation(organizationId, {
        role,
        branchId: branchId || undefined,
        intendedUsername: intendedUsername.trim() || undefined,
        expiresInHours: 48,
      }),
    onSuccess: async (res) => {
      setIssuedToken(res.inviteToken);
      setIntendedUsername('');
      await queryClient.invalidateQueries({ queryKey: ['org-invitations', organizationId] });
      setFeedback({ tone: 'success', message: 'Single-use invitation link generated.' });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const updateMemberMutation = useMutation({
    mutationFn: ({
      memberId,
      nextRole,
      nextBranchId,
      isActive,
    }: {
      memberId: string;
      nextRole?: Role;
      nextBranchId?: string | null;
      isActive?: boolean;
    }) =>
      updateOrganizationMember(organizationId, memberId, {
        role: nextRole,
        branchId: nextBranchId,
        isActive,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['org-members', organizationId] });
      setFeedback({ tone: 'success', message: 'Member access updated.' });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) =>
      revokeOrganizationInvitation(organizationId, invitationId),
    onSuccess: async () => {
      setRevokeTargetId(null);
      await queryClient.invalidateQueries({ queryKey: ['org-invitations', organizationId] });
      setFeedback({ tone: 'success', message: 'Invitation revoked.' });
    },
    onError: (err: Error) => {
      setRevokeTargetId(null);
      setFeedback({ tone: 'critical', message: err.message });
    },
  });

  const recoverMutation = useMutation({
    mutationFn: () =>
      adminRecoverUser({
        organizationId,
        targetUserId: recoverTargetUserId,
        temporaryPassword,
      }),
    onSuccess: (res) => {
      setTemporaryPassword('');
      setRecoveryCodes(res.recoveryCodes);
      setFeedback({
        tone: 'success',
        message: 'Temporary password set and new recovery codes issued.',
      });
    },
    onError: (err: Error) => setFeedback({ tone: 'critical', message: err.message }),
  });

  if (!canAdministerOrg) {
    return (
      <EmptyState
        icon={Users}
        title="Owner access required"
        description="Only organization owners can manage team memberships, invitations, and account recovery."
      />
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteUrl = issuedToken
    ? `${origin}/invitations/accept?token=${encodeURIComponent(issuedToken)}`
    : '';
  const members = membersQuery.data?.members ?? [];
  const invitations = invitationsQuery.data?.invitations ?? [];
  const branches = branchesQuery.data?.branches ?? [];
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Management"
        title="Team & invitations"
        description="Assign roles and branch permissions, issue single-use invites, and assist teammates with account recovery."
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <DataTable
            rows={members}
            getRowKey={(m) => m.id}
            emptyState={
              <EmptyState
                icon={Users}
                title="No team members yet"
                description="Invite managers or counter operators using the invitation form."
              />
            }
            columns={[
              {
                key: 'member',
                header: 'Member',
                cell: (m) => (
                  <div>
                    <p className="font-medium">{m.displayName}</p>
                    <p className="text-xs text-[var(--qf-text-muted)]">
                      @{m.username ?? 'sso'} ·{' '}
                      {m.branchId ? (branchMap.get(m.branchId) ?? 'Scoped branch') : 'All branches'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'role',
                header: 'Role',
                cell: (m) => (
                  <select
                    aria-label={`Role for ${m.displayName}`}
                    value={m.role}
                    onChange={(e) =>
                      updateMemberMutation.mutate({
                        memberId: m.id,
                        nextRole: e.target.value as Role,
                      })
                    }
                    className="h-8 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2 text-xs"
                  >
                    <option value={ROLES.ORGANIZATION_OWNER}>Owner</option>
                    <option value={ROLES.BRANCH_MANAGER}>Branch Manager</option>
                    <option value={ROLES.COUNTER_OPERATOR}>Counter Operator</option>
                  </select>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                cell: (m) => (
                  <Badge tone={m.isActive ? 'success' : 'neutral'}>
                    {m.isActive ? 'Active' : 'Disabled'}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: 'Access',
                align: 'right',
                cell: (m) => (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={updateMemberMutation.isPending}
                    onClick={() =>
                      updateMemberMutation.mutate({ memberId: m.id, isActive: !m.isActive })
                    }
                  >
                    {m.isActive ? 'Disable' : 'Enable'}
                  </Button>
                ),
              },
            ]}
          />

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Pending &amp; past invitations</CardTitle>
                <CardDescription>
                  Single-use links expire automatically after 48 hours.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <DataTable
                rows={invitations}
                getRowKey={(inv) => inv.id}
                emptyState={
                  <p className="text-xs text-[var(--qf-text-muted)]">
                    No invitations have been issued yet.
                  </p>
                }
                columns={[
                  {
                    key: 'target',
                    header: 'Role & scope',
                    cell: (inv) => (
                      <div>
                        <p className="font-medium">{formatRoleLabel(inv.role)}</p>
                        <p className="text-xs text-[var(--qf-text-muted)]">
                          {inv.intendedUsername ? `@${inv.intendedUsername} · ` : ''}
                          {inv.branchId
                            ? (branchMap.get(inv.branchId) ?? 'Branch')
                            : 'All branches'}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    cell: (inv) =>
                      inv.acceptedAt ? (
                        <Badge tone="success">Accepted</Badge>
                      ) : inv.revokedAt ? (
                        <Badge tone="neutral">Revoked</Badge>
                      ) : new Date(inv.expiresAt) < new Date() ? (
                        <Badge tone="warning">Expired</Badge>
                      ) : (
                        <Badge tone="accent">Pending</Badge>
                      ),
                  },
                  {
                    key: 'expires',
                    header: 'Expires',
                    cell: (inv) => (
                      <span className="text-xs text-[var(--qf-text-muted)]">
                        {formatShortDate(inv.expiresAt)}
                      </span>
                    ),
                  },
                  {
                    key: 'actions',
                    header: 'Action',
                    align: 'right',
                    cell: (inv) =>
                      !inv.acceptedAt && !inv.revokedAt ? (
                        <Button size="sm" variant="ghost" onClick={() => setRevokeTargetId(inv.id)}>
                          Revoke
                        </Button>
                      ) : null,
                  },
                ]}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MailPlus className="h-4 w-4 text-[var(--qf-accent)]" />
                  <span>Invite teammate</span>
                </CardTitle>
                <CardDescription>Generate a secure single-use invitation link.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  issueMutation.mutate();
                }}
                className="space-y-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium">Role</label>
                  <select
                    value={role}
                    onChange={(e) =>
                      setRole(
                        e.target.value as
                          'ORGANIZATION_OWNER' | 'BRANCH_MANAGER' | 'COUNTER_OPERATOR',
                      )
                    }
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  >
                    <option value={ROLES.COUNTER_OPERATOR}>Counter Operator</option>
                    <option value={ROLES.BRANCH_MANAGER}>Branch Manager</option>
                    <option value={ROLES.ORGANIZATION_OWNER}>Owner</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Branch scope</label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  >
                    <option value="">All branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Intended username (optional)
                  </label>
                  <input
                    value={intendedUsername}
                    onChange={(e) => setIntendedUsername(e.target.value)}
                    placeholder="operator_jane"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <Button type="submit" loading={issueMutation.isPending} className="w-full">
                  Create invitation link
                </Button>
              </form>

              {issuedToken && (
                <div className="space-y-2 rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-3">
                  <p className="text-xs font-semibold">Single-use invitation link</p>
                  <p className="break-all font-mono text-[11px] text-[var(--qf-text-muted)]">
                    {inviteUrl}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(inviteUrl);
                      setCopiedInvite(true);
                      window.setTimeout(() => setCopiedInvite(false), 1800);
                    }}
                  >
                    {copiedInvite ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedInvite ? 'Copied' : 'Copy link'}</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[var(--qf-accent)]" />
                  <span>Staff password recovery</span>
                </CardTitle>
                <CardDescription>
                  Issue a temporary password &amp; fresh recovery codes for a locked teammate.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  recoverMutation.mutate();
                }}
                className="space-y-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium">Team member</label>
                  <select
                    required
                    value={recoverTargetUserId}
                    onChange={(e) => setRecoverTargetUserId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  >
                    <option value="">Select teammate...</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName} (@{m.username ?? 'sso'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Temporary password</label>
                  <input
                    required
                    type="password"
                    minLength={10}
                    value={temporaryPassword}
                    onChange={(e) => setTemporaryPassword(e.target.value)}
                    placeholder="At least 10 characters"
                    className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 text-sm"
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!recoverTargetUserId}
                  loading={recoverMutation.isPending}
                  className="w-full"
                >
                  Reset teammate password
                </Button>
              </form>

              {recoveryCodes && (
                <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
                  <p className="font-semibold">New one-time recovery codes</p>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[11px]">
                    {recoveryCodes.map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(revokeTargetId)}
        title="Revoke invitation?"
        description="This link will immediately stop working and cannot be reused."
        confirmLabel="Revoke invitation"
        loading={revokeMutation.isPending}
        onConfirm={() => revokeTargetId && revokeMutation.mutate(revokeTargetId)}
        onCancel={() => setRevokeTargetId(null)}
      />
    </div>
  );
}
