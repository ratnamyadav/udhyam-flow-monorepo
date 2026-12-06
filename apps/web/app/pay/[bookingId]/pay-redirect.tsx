'use client';

import { Button, FormError, Spinner } from '@udyamflow/ui';
import { useEffect, useRef, useState } from 'react';
import { HoldCountdown } from '@/components/public/countdown';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

// Starts checkout as soon as a real browser loads the page, then hands off
// to Stripe / Cashfree. The ref guard stops React strict mode's double
// effect from opening two gateway orders. The server builds the post-payment
// return URL itself (no open redirect).
export function PayRedirect({
  bookingId,
  label,
  holdExpiresAt,
}: {
  bookingId: string;
  label: string;
  holdExpiresAt: string | null;
}) {
  const checkout = trpc.payment.createCheckout.useMutation();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  function start() {
    setError(null);
    checkout
      .mutateAsync({ bookingId })
      .then((res) => {
        setLeaving(true);
        window.location.assign(res.redirectUrl);
      })
      .catch((err: unknown) =>
        setError(
          `The payment page didn’t open. ${errorMessage(err, 'Try again, or pay at the venue if that’s easier.')}`,
        ),
      );
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, []);

  // Back from the gateway restores this page from the back/forward cache.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setLeaving(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const busy = checkout.isPending || leaving;
  return (
    <div className="mt-5 grid gap-3">
      {busy && !error ? (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-mute">
          <Spinner />
          Opening secure payment…
        </p>
      ) : null}
      <FormError>{error}</FormError>
      <Button
        type="button"
        variant="accent"
        size="lg"
        className="w-full sm:w-auto"
        pending={busy}
        onClick={start}
      >
        {label}
      </Button>
      <HoldCountdown until={holdExpiresAt} className="text-sm text-ink-mute" />
    </div>
  );
}
