'use client';

import { useMutation } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { authClient } from '@udyamflow/auth/client';
import { formatDate } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  type Column,
  DataList,
  EmptyState,
  Field,
  FormError,
  Input,
  Page,
  QueryError,
  Section,
  Select,
  SkeletonList,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { MailPlus, Users } from 'lucide-react';
import { useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { browserTimezone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';

type Outputs = inferRouterOutputs<AppRouter>['team'];
type Member = Outputs['listMembers'][number];
type Invitation = Outputs['listPendingInvitations'][number];
type AssignableRole = 'member' | 'admin';

const ROLE_WORDS: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };
const roleWord = (r: string) => ROLE_WORDS[r] ?? 'Member';

const ROLE_HELP: { role: string; body: string }[] = [
  { role: 'Owner', body: 'Everything an admin can do. The owner can’t be removed or changed.' },
  { role: 'Admin', body: 'Can change settings, money and the team.' },
  { role: 'Member', body: 'Sees and manages bookings and customers.' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// BetterAuth's client returns `{ data, error }` instead of throwing; turn the
// error into a thrown one so react-query and errorMessage() see it.
async function call<T extends { error?: unknown } | null | undefined>(p: Promise<T>) {
  const res = await p;
  if (res?.error) {
    throw new Error((res.error as { message?: string }).message ?? '');
  }
  return res;
}

export default function TeamSettingsPage() {
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin, role: myRole, organizationId, user } = useWorkspace();
  const members = trpc.team.listMembers.useQuery();
  const invitations = trpc.team.listPendingInvitations.useQuery();
  const zone = browserTimezone();

  const refresh = () =>
    Promise.all([
      utils.team.listMembers.invalidate(),
      utils.team.listPendingInvitations.invalidate(),
    ]);

  const changeRole = useMutation({
    mutationFn: (v: { member: Member; role: AssignableRole }) =>
      call(
        authClient.organization.updateMemberRole({
          memberId: v.member.id,
          role: v.role,
          organizationId,
        }),
      ),
    onSuccess: async (_r, v) => {
      await refresh();
      toast.success(
        `${v.member.name ?? v.member.email} is now ${v.role === 'admin' ? 'an admin' : 'a member'}`,
      );
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't change the role.")),
  });

  const removeMember = useMutation({
    mutationFn: (m: Member) =>
      call(authClient.organization.removeMember({ memberIdOrEmail: m.id, organizationId })),
    onSuccess: async (_r, m) => {
      await refresh();
      toast.success(`${m.name ?? m.email} removed`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't remove them.")),
  });

  const resend = useMutation({
    mutationFn: (i: Invitation) =>
      call(
        authClient.organization.inviteMember({
          email: i.email,
          role: (i.role === 'admin' ? 'admin' : 'member') as AssignableRole,
          organizationId,
          resend: true,
        }),
      ),
    onSuccess: async (_r, i) => {
      await refresh();
      toast.success(`Invitation resent to ${i.email}`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't resend the invitation.")),
  });

  const cancelInvite = useMutation({
    mutationFn: (i: Invitation) =>
      call(authClient.organization.cancelInvitation({ invitationId: i.id })),
    onSuccess: async (_r, i) => {
      await refresh();
      toast.success(`Invitation for ${i.email} cancelled`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't cancel the invitation.")),
  });

  async function onRoleChange(m: Member, next: AssignableRole) {
    if (next === m.role) return;
    const name = m.name ?? m.email;
    const ok = await confirm(
      next === 'admin'
        ? {
            title: `Make ${name} an admin?`,
            body: 'Admins can change settings, money and the team, as well as bookings and customers.',
            confirmLabel: 'Make admin',
            cancelLabel: 'Keep as member',
          }
        : {
            title: `Make ${name} a member?`,
            body: 'Members see and manage bookings and customers, but can’t change settings, money or the team.',
            confirmLabel: 'Make member',
            cancelLabel: 'Keep as admin',
          },
    );
    if (ok) changeRole.mutate({ member: m, role: next });
  }

  async function onRemove(m: Member) {
    const name = m.name ?? m.email;
    const ok = await confirm({
      title: `Remove ${name}?`,
      body: 'They can’t sign in to this workspace any more. Their past bookings stay as they are. You can invite them again later.',
      confirmLabel: 'Remove access',
      cancelLabel: 'Keep access',
      tone: 'danger',
    });
    if (ok) removeMember.mutate(m);
  }

  async function onCancelInvite(i: Invitation) {
    const ok = await confirm({
      title: `Cancel the invitation for ${i.email}?`,
      body: 'The link we emailed them stops working. You can invite them again later.',
      confirmLabel: 'Cancel invitation',
      cancelLabel: 'Keep invitation',
      tone: 'danger',
    });
    if (ok) cancelInvite.mutate(i);
  }

  // Owners can't be changed or removed here; admins manage members, and only
  // the owner manages other admins.
  const canManage = (m: Member) =>
    isAdmin &&
    m.email !== user.email &&
    m.role !== 'owner' &&
    (myRole === 'owner' || m.role === 'member');

  const memberColumns: Column<Member>[] = [
    {
      key: 'name',
      header: 'Name',
      width: '2fr',
      cell: (m) => (
        <span className="block min-w-0">
          <span className="block font-medium text-ink">
            {m.name ?? m.email}
            {m.email === user.email ? (
              <span className="font-normal text-ink-soft"> (you)</span>
            ) : null}
          </span>
          {m.name ? <span className="block break-all text-sm text-ink-mute">{m.email}</span> : null}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      cell: (m) =>
        canManage(m) ? (
          <Select
            aria-label={`Role for ${m.name ?? m.email}`}
            className="w-36"
            value={
              changeRole.isPending && changeRole.variables?.member.id === m.id
                ? changeRole.variables.role
                : m.role
            }
            disabled={changeRole.isPending && changeRole.variables?.member.id === m.id}
            onChange={(e) => void onRoleChange(m, e.target.value as AssignableRole)}
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </Select>
        ) : (
          <Badge tone={m.role === 'owner' ? 'brand' : 'neutral'}>{roleWord(m.role)}</Badge>
        ),
    },
  ];

  const inviteColumns: Column<Invitation>[] = [
    {
      key: 'email',
      header: 'Email',
      width: '2fr',
      cell: (i) => <span className="break-all">{i.email}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      mobileLabel: true,
      cell: (i) => roleWord(i.role ?? 'member'),
    },
    {
      key: 'expires',
      header: 'Link works until',
      mobileLabel: true,
      cell: (i) =>
        i.expiresAt && new Date(i.expiresAt).getTime() < Date.now() ? (
          <Badge tone="warning">Expired</Badge>
        ) : i.expiresAt ? (
          formatDate(i.expiresAt, zone, { weekday: false })
        ) : (
          'No end date'
        ),
    },
  ];

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/team"
        memberNote="invite people, remove them or change their role"
      />

      <div
        className={
          isAdmin
            ? 'grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_360px]'
            : 'space-y-8'
        }
      >
        <div className="min-w-0 space-y-8">
          <Section id="members" title="People with access">
            <Card>
              {members.error ? (
                <CardBody>
                  <QueryError
                    message={errorMessage(members.error)}
                    retrying={members.isFetching}
                    onRetry={() => void members.refetch()}
                  />
                </CardBody>
              ) : !members.data ? (
                <SkeletonList rows={3} />
              ) : (
                <DataList
                  rows={members.data}
                  columns={memberColumns}
                  rowKey={(m) => m.id}
                  caption="People with access"
                  actions={
                    isAdmin
                      ? (m) =>
                          canManage(m) ? (
                            <Button
                              variant="danger-ghost"
                              size="sm"
                              className="max-sm:h-11"
                              pending={
                                removeMember.isPending && removeMember.variables?.id === m.id
                              }
                              onClick={() => void onRemove(m)}
                            >
                              Remove<span className="sr-only"> {m.name ?? m.email}</span>
                            </Button>
                          ) : null
                      : undefined
                  }
                  empty={
                    <EmptyState
                      icon={<Users />}
                      title="Nobody else here yet"
                      body={
                        isAdmin
                          ? 'Invite the people who help you run things, so they can see and manage bookings.'
                          : undefined
                      }
                    />
                  }
                />
              )}
            </Card>
          </Section>

          <Section
            id="invitations"
            title="Invitations waiting"
            description="People you’ve invited who haven’t joined yet."
          >
            <Card>
              {invitations.error ? (
                <CardBody>
                  <QueryError
                    message={errorMessage(invitations.error)}
                    retrying={invitations.isFetching}
                    onRetry={() => void invitations.refetch()}
                  />
                </CardBody>
              ) : !invitations.data ? (
                <SkeletonList rows={2} />
              ) : (
                <DataList
                  rows={invitations.data}
                  columns={inviteColumns}
                  rowKey={(i) => i.id}
                  caption="Invitations waiting"
                  actions={
                    isAdmin
                      ? (i) => (
                          <span className="flex flex-wrap gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="max-sm:h-11"
                              pending={resend.isPending && resend.variables?.id === i.id}
                              onClick={() => resend.mutate(i)}
                            >
                              Resend<span className="sr-only"> invitation to {i.email}</span>
                            </Button>
                            <Button
                              variant="danger-ghost"
                              size="sm"
                              className="max-sm:h-11"
                              pending={
                                cancelInvite.isPending && cancelInvite.variables?.id === i.id
                              }
                              onClick={() => void onCancelInvite(i)}
                            >
                              Cancel<span className="sr-only"> invitation for {i.email}</span>
                            </Button>
                          </span>
                        )
                      : undefined
                  }
                  empty={
                    <EmptyState
                      icon={<MailPlus />}
                      title="No invitations waiting"
                      body={
                        isAdmin
                          ? 'Invite someone with the form, and they’ll get an email with a link to join.'
                          : undefined
                      }
                    />
                  }
                />
              )}
            </Card>
          </Section>
        </div>

        <div className="min-w-0 space-y-6">
          {isAdmin ? <InviteForm organizationId={organizationId} onInvited={refresh} /> : null}
          <Card>
            <CardHeader title="What each role can do" />
            <CardBody>
              <dl className="space-y-3 text-sm">
                {ROLE_HELP.map((r) => (
                  <div key={r.role}>
                    <dt className="font-medium text-ink">{r.role}</dt>
                    <dd className="text-ink-mute">{r.body}</dd>
                  </div>
                ))}
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>
    </Page>
  );
}

function InviteForm({
  organizationId,
  onInvited,
}: {
  organizationId: string;
  onInvited: () => Promise<unknown>;
}) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AssignableRole>('member');
  const [emailError, setEmailError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const invite = useMutation({
    mutationFn: (v: { email: string; role: AssignableRole }) =>
      call(authClient.organization.inviteMember({ ...v, organizationId })),
    onSuccess: async (_r, v) => {
      await onInvited();
      setEmail('');
      setRole('member');
      toast.success(`Invitation sent to ${v.email}`);
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setEmailError('Enter an email address like name@example.com.');
      emailRef.current?.focus();
      return;
    }
    invite.mutate({ email: value, role });
  }

  return (
    <Card>
      <CardHeader
        title="Invite someone"
        description="They’ll get an email with a link to join this workspace."
      />
      <form noValidate onSubmit={submit}>
        <CardBody className="space-y-4">
          <Field label="Email" error={emailError} required>
            <Input
              ref={emailRef}
              type="email"
              autoComplete="off"
              inputMode="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
            />
          </Field>
          <Field
            label="Role"
            hint={
              role === 'admin'
                ? 'Can change settings, money and the team.'
                : 'Sees and manages bookings and customers.'
            }
          >
            <Select value={role} onChange={(e) => setRole(e.target.value as AssignableRole)}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </Select>
          </Field>
          <FormError>
            {invite.error ? errorMessage(invite.error, "Couldn't send the invitation.") : null}
          </FormError>
        </CardBody>
        <CardFooter>
          <Button type="submit" pending={invite.isPending} className="w-full sm:w-auto">
            Send invitation
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
