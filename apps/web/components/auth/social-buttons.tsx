'use client';

import { authClient } from '@udyamflow/auth/client';
import { Button, FormError, Skeleton } from '@udyamflow/ui';
import { useState } from 'react';
import { errorMessage } from '@/lib/errors';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { trpc } from '@/lib/trpc/react';

// "Continue with Google" when it's configured on the server. The space is
// held while that's being checked so the email form below doesn't jump.
export function SocialButtons({ callbackUrl }: { callbackUrl: string }) {
  const providers = trpc.auth.providers.useQuery(undefined, { staleTime: 60_000 });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const target = safeCallbackUrl(callbackUrl);

  async function google() {
    setError(null);
    setPending(true);
    try {
      const res = await authClient.signIn.social({ provider: 'google', callbackURL: target });
      if (res.error) {
        setError(errorMessage(res.error, "Google sign-in didn't start. Try again."));
        setPending(false);
      }
    } catch (e) {
      setError(errorMessage(e, "Google sign-in didn't start. Try again."));
      setPending(false);
    }
  }

  if (providers.isPending) {
    return (
      <div className="mb-6" aria-hidden>
        <Skeleton className="h-12 w-full" />
        <div className="mt-6 h-5" />
      </div>
    );
  }
  if (!providers.data?.google) return null;

  return (
    <div className="mb-6">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        onClick={google}
        pending={pending}
      >
        {pending ? null : <GoogleMark />}
        Continue with Google
      </Button>
      <FormError className="mt-3">{error}</FormError>
      <div className="mt-6 flex items-center gap-3 text-sm text-ink-soft">
        <div className="h-px flex-1 bg-border" />
        or use your email
        <div className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

// Google's own mark keeps Google's colours (brand requirement), so it's the
// one place colours aren't tokens.
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.56c2.08-1.92 3.28-4.75 3.28-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.56-2.77c-.99.67-2.25 1.07-3.72 1.07-2.86 0-5.28-1.93-6.14-4.53H2.18v2.84A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.86 14.12a6.62 6.62 0 0 1 0-4.24V7.04H2.18a11 11 0 0 0 0 9.92l3.68-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.07.56 4.21 1.65l3.16-3.16C17.46 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.04l3.68 2.84C6.72 7.31 9.14 5.38 12 5.38z"
      />
    </svg>
  );
}
