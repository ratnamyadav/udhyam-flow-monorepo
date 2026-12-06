'use client';

import { emailOtp, signIn } from '@udyamflow/auth/client';
import { Button, Field, FormError, Input } from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/errors';

const RESEND_AFTER_SECONDS = 30;
const CODE_LENGTH = 6;

type AuthError = { code?: string; message?: string } | null | undefined;

function codeError(err: AuthError): string {
  if (err?.code === 'TOO_MANY_ATTEMPTS' || err?.code === 'OTP_EXPIRED') {
    return 'That code can no longer be used. Send a new one.';
  }
  if (err?.code === 'INVALID_OTP') {
    return "That code isn't right. Check the latest email and try again.";
  }
  return errorMessage(err, "We couldn't sign you in. Try again.");
}

// Passwordless sign-in: email → 6-digit code → signed in. Signing in with a
// new email creates the account, so sign-up uses the same form with a name
// field (`askName`).
export function EmailCodeForm({
  askName = false,
  callbackUrl,
  submitLabel,
}: {
  askName?: boolean;
  callbackUrl: string;
  /** Code-step button: says what happens ("Sign in", "Create account"). */
  submitLabel: string;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'send' | 'verify' | null>(null);
  const lastTried = useRef<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function sendCode(to: string) {
    setPending('send');
    setError(null);
    try {
      const res = await emailOtp.sendVerificationOtp({ email: to, type: 'sign-in' });
      if (res.error) {
        setError(errorMessage(res.error, "We couldn't send the code. Try again."));
        return;
      }
      setSentTo(to);
      setCode('');
      lastTried.current = null;
      setCooldown(RESEND_AFTER_SECONDS);
      codeRef.current?.focus();
    } catch (err) {
      setError(errorMessage(err, "We couldn't send the code. Try again."));
    } finally {
      setPending(null);
    }
  }

  async function verify(otp: string) {
    if (!sentTo || pending) return;
    lastTried.current = otp;
    setPending('verify');
    setError(null);
    try {
      const res = await signIn.emailOtp({
        email: sentTo,
        otp,
        ...(askName && name.trim() ? { name: name.trim() } : {}),
      });
      if (res.error) {
        setError(codeError(res.error));
        setPending(null);
        codeRef.current?.select();
        return;
      }
      // Connecting an AI assistant (OAuth sign-in, the URL carries a signed
      // `sig`): the auth client is already following the flow's redirect.
      if (new URLSearchParams(window.location.search).has('sig')) return;
      router.push(callbackUrl);
    } catch (err) {
      setError(codeError(err as AuthError));
      setPending(null);
    }
  }

  function onRequest(e: FormEvent) {
    e.preventDefault();
    void sendCode(email.trim().toLowerCase());
  }

  function onVerify(e: FormEvent) {
    e.preventDefault();
    if (code.length === CODE_LENGTH) void verify(code);
  }

  if (sentTo) {
    return (
      <form onSubmit={onVerify} className="space-y-5" noValidate>
        <p className="text-base text-ink-mute">
          We emailed a 6-digit code to <span className="font-semibold text-ink">{sentTo}</span>. It
          works for 10 minutes.
        </p>
        <Field label="6-digit code">
          <Input
            ref={codeRef}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={CODE_LENGTH}
            autoFocus
            value={code}
            onChange={(e) => {
              const next = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
              setCode(next);
              // Typed, pasted or filled from the SMS/email suggestion: go.
              if (next.length === CODE_LENGTH && next !== lastTried.current) void verify(next);
            }}
            className="font-display text-xl font-semibold tracking-[0.35em] tabular-nums"
          />
        </Field>

        <FormError>{error}</FormError>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          pending={pending === 'verify'}
          disabled={code.length !== CODE_LENGTH}
        >
          {pending === 'verify' ? 'Checking code' : submitLabel}
        </Button>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <button
            type="button"
            className="min-h-11 text-ink-mute underline decoration-border-strong underline-offset-4 hover:text-ink sm:min-h-9"
            onClick={() => {
              setSentTo(null);
              setError(null);
            }}
          >
            Use a different email
          </button>
          <button
            type="button"
            className="min-h-11 text-ink-mute underline decoration-border-strong underline-offset-4 hover:text-ink disabled:no-underline disabled:opacity-70 sm:min-h-9"
            disabled={!!pending || cooldown > 0}
            onClick={() => void sendCode(sentTo)}
          >
            <span aria-live="polite">
              {pending === 'send'
                ? 'Sending a new code'
                : cooldown > 0
                  ? `Send a new code in ${cooldown}s`
                  : 'Send a new code'}
            </span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={onRequest} className="space-y-5">
      {askName ? (
        <Field label="Your name">
          <Input
            name="name"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      ) : null}
      <Field label="Email">
        <Input
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>

      <FormError>{error}</FormError>

      <Button type="submit" size="lg" className="w-full" pending={pending === 'send'}>
        Email me a code
      </Button>
    </form>
  );
}
