'use client';

import { Button, FormError, Spinner } from '@udyamflow/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCashfreeJs } from '../memberships/cashfree-mandate-checkout';

export function CashfreePaymentCheckout({
  sessionId,
  mode,
}: {
  sessionId: string;
  mode: 'sandbox' | 'production';
}) {
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const started = useRef(false);
  const open = useCallback(async () => {
    setOpening(true);
    setError(null);
    try {
      await loadCashfreeJs();
      if (!window.Cashfree) throw new Error('unavailable');
      const result = await window
        .Cashfree({ mode })
        .checkout({ paymentSessionId: sessionId, redirectTarget: '_self' });
      if (result?.error) throw new Error('failed');
    } catch {
      // Cashfree's SDK messages aren't written for customers.
      setError(
        'The payment page didn’t open. Check your connection and try again. You haven’t been charged.',
      );
      setOpening(false);
    }
  }, [sessionId, mode]);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void open();
    }
  }, [open]);
  return (
    <section className="rounded-[var(--radius-container)] border border-border bg-surface p-5 sm:p-6">
      <h1 className="text-2xl font-semibold leading-tight text-ink">Complete your payment</h1>
      {opening && !error ? (
        <p role="status" className="mt-2 flex items-center gap-2 text-base text-ink-mute">
          <Spinner />
          Opening secure checkout…
        </p>
      ) : (
        <p className="mt-2 text-base text-ink-mute">Pay securely with UPI, card or net banking.</p>
      )}
      <FormError className="mt-4">{error}</FormError>
      <Button
        type="button"
        variant="accent"
        size="lg"
        className="mt-5 w-full sm:w-auto"
        pending={opening && !error}
        onClick={() => void open()}
      >
        Continue to payment
      </Button>
    </section>
  );
}
