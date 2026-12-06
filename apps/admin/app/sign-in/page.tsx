'use client';

import { emailOtp, signIn } from '@udyamflow/auth/client';
import { Button, Card, CardBody, Field, FormError, Input, Logo } from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

type AuthError = { code?: string; status?: number } | null | undefined;

// Plain-language copy for BetterAuth failures; never its raw message.
function sendError(err: AuthError): string {
  if (err?.status === 429) return 'Too many codes asked for. Wait a minute, then try again.';
  return "We couldn't send the code. Check the address and try again.";
}

function codeError(err: AuthError): string {
  if (err?.code === 'TOO_MANY_ATTEMPTS' || err?.code === 'OTP_EXPIRED')
    return 'That code can no longer be used. Send a new one.';
  if (err?.code === 'INVALID_OTP')
    return "That code isn't right. Check the latest email and try again.";
  if (err?.status === 429) return 'Too many tries. Wait a minute, then try again.';
  return "We couldn't sign you in. Try again.";
}

// Same passwordless sign-in as the main app: email → 6-digit code. Anyone can
// sign in here; non-staff then see the "staff only" page.
export default function AdminSignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'send' | 'verify' | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send(to: string) {
    setPending('send');
    setError(null);
    try {
      const res = await emailOtp.sendVerificationOtp({ email: to, type: 'sign-in' });
      if (res.error) {
        setError(sendError(res.error));
        return false;
      }
      setCooldown(RESEND_SECONDS);
      return true;
    } catch {
      setError("We couldn't reach UdyamFlow. Check your connection and try again.");
      return false;
    } finally {
      setPending(null);
    }
  }

  async function onSubmitEmail(e: React.FormEvent) {
    e.preventDefault();
    const to = email.trim().toLowerCase();
    if (!to) return;
    if (await send(to)) setSentTo(to);
  }

  async function onSubmitCode(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo || code.length !== CODE_LENGTH) return;
    setPending('verify');
    setError(null);
    try {
      const res = await signIn.emailOtp({ email: sentTo, otp: code });
      if (res.error) {
        setError(codeError(res.error));
        setPending(null);
        return;
      }
      router.replace('/dashboard');
      router.refresh();
    } catch {
      setError("We couldn't reach UdyamFlow. Check your connection and try again.");
      setPending(null);
    }
  }

  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4 py-10">
      <Card className="w-full max-w-[25rem]">
        <CardBody className="space-y-6 p-6 sm:p-8">
          <Logo />
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-semibold leading-tight text-ink">
              Staff sign-in
            </h1>
            <p className="text-sm text-ink-mute">
              For people who work at UdyamFlow. Businesses sign in at the main app.
            </p>
          </div>

          {sentTo ? (
            <form onSubmit={onSubmitCode} className="space-y-4" noValidate>
              <p className="text-sm text-ink-mute">
                We emailed a 6-digit code to <span className="font-medium text-ink">{sentTo}</span>.
                {resent ? ' A new one is on its way.' : null}
              </p>
              <Field label="6-digit code">
                <Input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={CODE_LENGTH}
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
                  className="font-display text-lg tracking-[0.3em] tabular-nums"
                />
              </Field>
              <FormError>{error}</FormError>
              <Button
                type="submit"
                className="w-full"
                pending={pending === 'verify'}
                disabled={code.length !== CODE_LENGTH || pending === 'send'}
              >
                {pending === 'verify' ? 'Checking code' : 'Sign in'}
              </Button>
              <div className="flex flex-wrap justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  pending={pending === 'send'}
                  disabled={!!pending || cooldown > 0}
                  onClick={async () => {
                    setCode('');
                    if (await send(sentTo)) setResent(true);
                  }}
                >
                  {pending === 'send'
                    ? 'Sending a new code'
                    : cooldown > 0
                      ? `Send a new code in ${cooldown}s`
                      : 'Send a new code'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!!pending}
                  onClick={() => {
                    setSentTo(null);
                    setCode('');
                    setError(null);
                    setResent(false);
                  }}
                >
                  Use a different email
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={onSubmitEmail} className="space-y-4">
              <Field label="Work email" required>
                <Input
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <FormError>{error}</FormError>
              <Button type="submit" className="w-full" pending={pending === 'send'}>
                {pending === 'send' ? 'Sending code' : 'Email me a code'}
              </Button>
            </form>
          )}
        </CardBody>
      </Card>
    </main>
  );
}
