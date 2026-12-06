'use client';

import { authClient } from '@udyamflow/auth/client';
import { Button, buttonVariants, FormError, Logo, Skeleton } from '@udyamflow/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errorMessage } from '@/lib/errors';

// Accept-invitation flow. The invitation id is the path param; on submit we
// call authClient.organization.acceptInvitation. If the user isn't signed in
// yet, we send them to /sign-in?callbackUrl=… and bounce back here.

type Invitation = {
  organizationName?: string;
  inviterEmail?: string;
  role?: string;
  email?: string;
};

const ROLE_WORDS: Record<string, string> = {
  owner: 'an owner',
  admin: 'an admin',
  member: 'a team member',
};

export default function AcceptInvitationPage() {
  const router = useRouter();
  const { invitationId } = useParams<{ invitationId: string }>();
  const session = authClient.useSession();
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [lookup, setLookup] = useState<'loading' | 'ok' | 'failed'>('loading');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session.isPending) return;
    if (!session.data?.user) {
      const target = `/accept-invitation/${invitationId}`;
      router.replace(`/sign-in?callbackUrl=${encodeURIComponent(target)}`);
    }
  }, [session, invitationId, router]);

  // Who invited you, to what, as what. Only readable by the invited email.
  useEffect(() => {
    if (!session.data?.user) return;
    let cancelled = false;
    authClient.organization
      .getInvitation({ query: { id: invitationId } })
      .then((res) => {
        if (cancelled) return;
        if (res.data) {
          setInvite(res.data as Invitation);
          setLookup('ok');
        } else {
          setLookup('failed');
        }
      })
      .catch(() => !cancelled && setLookup('failed'));
    return () => {
      cancelled = true;
    };
  }, [session.data?.user, invitationId]);

  async function onAccept(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await authClient.organization.acceptInvitation({ invitationId });
      if (res.error) {
        setError(
          errorMessage(
            res.error,
            "This invitation couldn't be accepted. Ask whoever invited you to send a new one.",
          ),
        );
        setPending(false);
        return;
      }
      // Make the joined workspace the active one (harmless if already set).
      const orgId = res.data?.invitation?.organizationId;
      if (orgId) {
        const active = await authClient.organization.setActive({ organizationId: orgId });
        if (active.error) console.warn('organization.setActive failed', active.error);
      }
      router.replace('/dashboard');
    } catch (err) {
      setError(errorMessage(err, "This invitation couldn't be accepted. Try again."));
      setPending(false);
    }
  }

  const user = session.data?.user;
  const workspace = invite?.organizationName;
  const role = invite?.role ? (ROLE_WORDS[invite.role] ?? 'a team member') : null;

  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex h-16 items-center border-b border-border bg-surface px-4 sm:px-6">
        <Link href="/" aria-label="UdyamFlow home">
          <Logo />
        </Link>
      </header>
      <main id="main" className="mx-auto w-full max-w-md px-4 py-12">
        {!user || lookup === 'loading' ? (
          <div role="status" aria-label="Loading your invitation" className="space-y-4">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="mt-4 h-12 w-40" />
          </div>
        ) : (
          <form onSubmit={onAccept}>
            <h1 className="font-display text-3xl font-bold leading-tight text-ink [font-stretch:112%]">
              {workspace ? `Join ${workspace}` : 'Join the workspace'}
            </h1>
            <p className="mt-3 text-base text-ink-mute">
              {invite?.inviterEmail ? (
                <>
                  <strong className="font-semibold text-ink">{invite.inviterEmail}</strong> invited
                  you
                  {role ? ` as ${role}` : ''}.{' '}
                </>
              ) : null}
              You're signed in as <strong className="font-semibold text-ink">{user.email}</strong>.
            </p>
            {lookup === 'failed' ? (
              <p className="mt-3 text-sm text-ink-mute">
                We couldn't load the invitation details. If it was sent to a different email, sign
                out and sign in with that one.
              </p>
            ) : null}
            <FormError className="mt-5">{error}</FormError>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" pending={pending}>
                {workspace ? `Join ${workspace}` : 'Join workspace'}
              </Button>
              <Link href="/dashboard" className={buttonVariants({ variant: 'ghost', size: 'lg' })}>
                Not now
              </Link>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
