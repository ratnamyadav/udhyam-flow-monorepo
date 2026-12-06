'use client';

import { Button, Spinner } from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

/**
 * Re-renders the (server) page every few seconds while something settles
 * elsewhere — a bank approving automatic payments, a webhook landing — with a
 * visible "Checking…" line and a manual "Check again". Stops after
 * `maxAttempts`, then says so instead of spinning forever.
 */
export function AutoRefresh({
  intervalMs = 5000,
  maxAttempts = 12,
  checkingLabel = 'Checking…',
  stoppedLabel = 'Still waiting. Check again in a little while.',
}: {
  intervalMs?: number;
  maxAttempts?: number;
  checkingLabel?: string;
  stoppedLabel?: string;
}) {
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);
  const [pending, startTransition] = useTransition();
  const stopped = attempts >= maxAttempts;

  useEffect(() => {
    if (stopped) return;
    const id = setInterval(() => {
      startTransition(() => router.refresh());
      setAttempts((n) => n + 1);
    }, intervalMs);
    return () => clearInterval(id);
  }, [stopped, intervalMs, router]);

  return (
    <div className="mt-5 flex flex-wrap items-center gap-3" role="status" aria-live="polite">
      <span className="inline-flex items-center gap-2 text-sm text-ink-mute">
        {stopped ? null : <Spinner />}
        {stopped ? stoppedLabel : checkingLabel}
      </span>
      <Button
        variant="outline"
        size="sm"
        pending={pending}
        onClick={() => {
          setAttempts(0);
          startTransition(() => router.refresh());
        }}
      >
        Check again
      </Button>
    </div>
  );
}
