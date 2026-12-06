'use client';

import { authClient, emailOtp, signOut } from '@udyamflow/auth/client';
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
import { useEffect, useRef, useState } from 'react';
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
        <EmailCard />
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

const CODE_LENGTH = 6;
const RESEND_AFTER_SECONDS = 30;

type AuthError = { code?: string; message?: string; status?: number } | null | undefined;

function changeEmailError(err: unknown, fallback: string): string {
  const e = err as AuthError;
  if (e?.code === 'TOO_MANY_ATTEMPTS' || e?.code === 'OTP_EXPIRED') {
    return 'That code can no longer be used. Send a new one.';
  }
  if (e?.code === 'INVALID_OTP') return "That code isn't right. Check the latest email.";
  if (/already in use/i.test(e?.message ?? '')) {
    return 'That email already has its own UdyamFlow account. Use a different one.';
  }
  if (e?.status === 401) return 'Your session ended. Sign in again to continue.';
  if (e?.status === 400 || e?.status === 429) {
    return "We couldn't send a code just now. Wait a minute and try again.";
  }
  return errorMessage(err, fallback);
}

/** Move the sign-in to a new address: a code goes there, entering it confirms. */
function EmailCard() {
  const { user } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const [current, setCurrent] = useState(user.email);
  const [step, setStep] = useState<'view' | 'address' | 'code'>('view');
  const [newEmail, setNewEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  usePageGuard(step !== 'view' && (newEmail.trim() !== '' || code !== ''));

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function reset() {
    setStep('view');
    setNewEmail('');
    setCode('');
    setError(null);
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const to = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      setError('Enter an email address like name@example.com.');
      emailRef.current?.focus();
      return;
    }
    if (to === current.toLowerCase()) {
      setError('That’s the email you already use.');
      emailRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    const res = await emailOtp
      .requestEmailChange({ newEmail: to })
      .catch((err: unknown) => ({ error: err }));
    setPending(false);
    if (res?.error) {
      setError(changeEmailError(res.error, "We couldn't send the code. Try again."));
      return;
    }
    setNewEmail(to);
    setCode('');
    setStep('code');
    setCooldown(RESEND_AFTER_SECONDS);
    requestAnimationFrame(() => codeRef.current?.focus());
  }

  async function confirmCode(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== CODE_LENGTH) {
      setError('Enter the 6-digit code from the email.');
      codeRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    const res = await emailOtp
      .changeEmail({ newEmail, otp: code })
      .catch((err: unknown) => ({ error: err }));
    setPending(false);
    if (res?.error) {
      setError(changeEmailError(res.error, 'That code didn’t work. Send a new code.'));
      codeRef.current?.select();
      return;
    }
    setCurrent(newEmail);
    reset();
    toast.success(`Email changed. Sign in with ${newEmail} from now on`);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader
        title="Sign-in email"
        description="You sign in with a code sent to this address. Workspace emails come here too."
      />
      {step === 'view' ? (
        <>
          <CardBody>
            <p className="break-all text-base text-ink">{current}</p>
          </CardBody>
          <CardFooter>
            <Button
              variant="outline"
              onClick={() => {
                setStep('address');
                requestAnimationFrame(() => emailRef.current?.focus());
              }}
            >
              Change email
            </Button>
          </CardFooter>
        </>
      ) : step === 'address' ? (
        <form noValidate onSubmit={sendCode}>
          <CardBody className="space-y-4">
            <Field
              label="New email"
              hint="We'll send a code there to make sure it's yours."
              error={error}
              required
            >
              <Input
                ref={emailRef}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={newEmail}
                onChange={(e) => {
                  setNewEmail(e.target.value);
                  setError(null);
                }}
              />
            </Field>
          </CardBody>
          <CardFooter>
            <Button type="submit" pending={pending}>
              Send code
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Keep {current}
            </Button>
          </CardFooter>
        </form>
      ) : (
        <form noValidate onSubmit={confirmCode}>
          <CardBody className="space-y-4">
            <p className="text-sm text-ink-mute">
              We sent a 6-digit code to <span className="font-semibold text-ink">{newEmail}</span>.
              It works for 10 minutes. If nothing arrives, check spam; that address may also already
              have its own UdyamFlow account.
            </p>
            <Field label="6-digit code" error={error} required>
              <Input
                ref={codeRef}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={CODE_LENGTH}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH));
                  setError(null);
                }}
                className="font-display text-xl font-semibold tracking-[0.35em] tabular-nums"
              />
            </Field>
          </CardBody>
          <CardFooter>
            <Button type="submit" pending={pending}>
              Change email
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={cooldown > 0 || pending}
              onClick={() => void sendCode()}
            >
              {cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </CardFooter>
        </form>
      )}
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
