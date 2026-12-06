'use client';

import type { TenantTheme } from '@udyamflow/tokens';
import { Button, FormError, Spinner } from '@udyamflow/ui';
import { useCallback, useEffect, useRef, useState } from 'react';

// Opens Cashfree's hosted mandate-approval checkout. Cashfree Subscriptions
// return a `subscription_session_id`, not a URL; the documented web flow is
// Cashfree.js v3 `subscriptionsCheckout({ subsSessionId, redirectTarget })`.
// Cashfree then redirects back to the subscription's return_url.

const CASHFREE_JS = 'https://sdk.cashfree.com/js/v3/cashfree.js';

type CashfreeInstance = {
  checkout: (opts: {
    paymentSessionId: string;
    redirectTarget: '_self';
  }) => Promise<{ error?: { message?: string } } | undefined>;
  subscriptionsCheckout: (opts: {
    subsSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_top';
  }) => Promise<{ error?: { message?: string } } | undefined>;
};

declare global {
  interface Window {
    Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => CashfreeInstance;
  }
}

let scriptPromise: Promise<void> | null = null;
export function loadCashfreeJs(): Promise<void> {
  if (window.Cashfree) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = CASHFREE_JS;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load Cashfree checkout'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export function CashfreeMandateCheckout({
  sessionId,
  mode,
  title = 'Set up automatic payments',
  description = 'We’re opening Cashfree’s secure page so you can approve automatic payments with UPI, net banking or your card. You’ll come back here when it’s done.',
}: {
  sessionId: string;
  mode: 'sandbox' | 'production';
  /** Kept for existing callers; colours come from the page's CSS variables. */
  theme?: TenantTheme;
  title?: string;
  description?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const started = useRef(false);

  const open = useCallback(async () => {
    setError(null);
    setOpening(true);
    try {
      await loadCashfreeJs();
      if (!window.Cashfree) throw new Error('unavailable');
      const result = await window.Cashfree({ mode }).subscriptionsCheckout({
        subsSessionId: sessionId,
        redirectTarget: '_self',
      });
      if (result?.error) throw new Error('failed');
    } catch {
      // Cashfree's SDK messages aren't written for customers.
      setError(
        'The approval page didn’t open. Check your connection and try again. Nothing has been charged.',
      );
      setOpening(false);
    }
  }, [mode, sessionId]);

  // Auto-open once; the button stays as a manual fallback.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void open();
  }, [open]);

  const busy = opening && !error;
  return (
    <section className="rounded-[var(--radius-container)] border border-border bg-surface p-5 sm:p-6">
      <h1 className="text-2xl font-semibold leading-tight text-ink">{title}</h1>
      <p className="mt-2 text-base leading-relaxed text-ink-mute">{description}</p>
      {busy ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-ink-mute">
          <Spinner />
          Opening Cashfree…
        </p>
      ) : null}
      <FormError className="mt-4">{error}</FormError>
      <Button
        type="button"
        variant="accent"
        size="lg"
        className="mt-5 w-full sm:w-auto"
        pending={busy}
        onClick={() => void open()}
      >
        Continue to approve
      </Button>
    </section>
  );
}
