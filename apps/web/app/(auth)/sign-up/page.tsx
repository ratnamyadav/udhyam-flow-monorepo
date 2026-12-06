'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AuthFallback } from '@/components/auth/auth-fallback';
import { EmailCodeForm } from '@/components/auth/email-code-form';
import { SocialButtons } from '@/components/auth/social-buttons';
import { safeCallbackUrl } from '@/lib/safe-redirect';

const DEFAULT_CALLBACK = '/onboarding/account';

// useSearchParams forces dynamic rendering — wrap in Suspense.
export default function SignUpPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <SignUpInner />
    </Suspense>
  );
}

function SignUpInner() {
  const params = useSearchParams();
  // Preserved so invitees land back on /accept-invitation/… after signing up.
  const callbackUrl = safeCallbackUrl(params.get('callbackUrl'), DEFAULT_CALLBACK);
  const signInHref =
    callbackUrl === DEFAULT_CALLBACK
      ? '/sign-in'
      : `/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <div className="w-full max-w-md">
      <h1 className="font-display text-3xl font-bold leading-tight text-ink [font-stretch:112%]">
        Start free
      </h1>
      <p className="mb-8 mt-3 text-base text-ink-mute">
        Free for 6 months from the day you create your workspace. No card needed. Already have an
        account?{' '}
        <Link
          href={signInHref}
          className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
        >
          Sign in
        </Link>
      </p>

      <SocialButtons callbackUrl={callbackUrl} />

      <EmailCodeForm askName callbackUrl={callbackUrl} submitLabel="Create account" />
      <p className="mt-5 text-xs text-ink-soft">
        By creating an account you agree to our{' '}
        <Link href="/legal/terms" className="underline underline-offset-2 hover:text-ink">
          terms
        </Link>{' '}
        and{' '}
        <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-ink">
          privacy policy
        </Link>
        .
      </p>
    </div>
  );
}
