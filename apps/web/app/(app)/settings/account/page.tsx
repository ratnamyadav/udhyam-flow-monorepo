'use client';

import { authClient, signOut } from '@udyamflow/auth/client';
import {
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Field,
  FormError,
  Input,
  Page,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ThemeChoice } from '@/components/app-shell/account-menu';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { usePageGuard } from '@/lib/use-unsaved-guard';

export default function AccountPage() {
  return (
    <Page width="narrow">
      <SettingsPageHeader href="/settings/account" />
      <div className="space-y-6">
        <ProfileCard />
        <AppearanceCard />
        <DeleteAccountCard />
      </div>
    </Page>
  );
}

function ProfileCard() {
  const { user } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState(user.name ?? '');
  const [name, setName] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const dirty = name.trim() !== saved;
  usePageGuard(dirty);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = name.trim();
    if (v.length < 2) {
      setError('Enter your name, at least 2 letters.');
      ref.current?.focus();
      return;
    }
    setPending(true);
    setSubmitError(null);
    const res = await authClient.updateUser({ name: v }).catch((err: unknown) => ({ error: err }));
    setPending(false);
    if (res?.error) {
      setSubmitError(errorMessage(res.error, "Couldn't save your name. Try again."));
      return;
    }
    setSaved(v);
    setName(v);
    toast.success('Name saved');
    router.refresh();
  }

  return (
    <Card>
      <CardHeader title="You" description="How your team sees you in UdyamFlow." />
      <form noValidate onSubmit={submit}>
        <CardBody className="space-y-4">
          <Field label="Your name" error={error} required>
            <Input
              ref={ref}
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </Field>
          <Field
            label="Email"
            hint="You sign in with a code sent here. To use a different email, write to support."
          >
            <Input type="email" value={user.email} readOnly />
          </Field>
          <FormError>{submitError}</FormError>
        </CardBody>
        <CardFooter>
          <Button type="submit" pending={pending} disabled={!dirty}>
            Save name
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function AppearanceCard() {
  return (
    <Card>
      <CardHeader
        title="Appearance"
        description="Auto follows your phone or computer's light or dark setting. This only changes how UdyamFlow looks for you."
      />
      <CardBody>
        <ThemeChoice />
      </CardBody>
    </Card>
  );
}

function DeleteAccountCard() {
  const confirm = useConfirm();
  const deleteAccount = trpc.auth.deleteAccount.useMutation({
    onSuccess: async () => {
      await signOut().catch(() => {});
      window.location.assign('/');
    },
  });

  async function onDelete() {
    const ok = await confirm({
      title: 'Delete your account?',
      body: "Your sign-in is deleted and you're removed from every workspace. A workspace you run on your own is closed: its plan and customers' memberships are cancelled and its booking page stops taking bookings. This can't be undone.",
      confirmLabel: 'Delete my account',
      cancelLabel: 'Keep my account',
      tone: 'danger',
    });
    if (ok) deleteAccount.mutate({ confirm: 'DELETE' });
  }

  return (
    <Card>
      <CardHeader title="Delete account" />
      <CardBody className="space-y-2 text-sm text-ink-mute">
        <p>This permanently deletes your sign-in and removes you from every workspace.</p>
        <p>
          If you run a workspace on your own, it's closed: your UdyamFlow plan and customers'
          monthly memberships are cancelled, and its booking page stops taking bookings. If others
          work in the workspace with you, make one of them an owner first.
        </p>
        <p>
          Booking, invoice and payment records are kept as tax law requires. See our{' '}
          <Link href="/legal/privacy" className="text-ink underline underline-offset-4">
            privacy policy
          </Link>
          .
        </p>
        <FormError>{deleteAccount.error ? errorMessage(deleteAccount.error) : null}</FormError>
      </CardBody>
      <CardFooter>
        <Button variant="danger" pending={deleteAccount.isPending} onClick={onDelete}>
          Delete my account
        </Button>
      </CardFooter>
    </Card>
  );
}
