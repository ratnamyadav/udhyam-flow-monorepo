'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AuthFallback } from '@/components/auth/auth-fallback';
import { EmailCodeForm } from '@/components/auth/email-code-form';
import { SocialButtons } from '@/components/auth/social-buttons';
import { safeCallbackUrl } from '@/lib/safe-redirect';

export default function SignInPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <SignInInner />
    </Suspense>
  );
}

function SignInInner() {
  const params = useSearchParams();
  // Only same-origin relative paths — never bounce users to another site.
  const callbackUrl = safeCallbackUrl(params.get('callbackUrl'));
  const signUpHref =
    callbackUrl === '/dashboard'
      ? '/sign-up'
      : `/sign-up?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <div className="w-full max-w-md">
      <h1 className="font-display text-3xl font-bold leading-tight text-ink [font-stretch:112%]">
        Sign in
      </h1>
      <p className="mb-8 mt-3 text-base text-ink-mute">
        We'll email you a 6-digit code, no password needed. If the email is new to UdyamFlow,
        signing in creates your account.{' '}
        <Link
          href={signUpHref}
          className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
        >
          Start free instead
        </Link>
      </p>

      <SocialButtons callbackUrl={callbackUrl} />

      <EmailCodeForm callbackUrl={callbackUrl} submitLabel="Sign in" />
    </div>
  );
}
