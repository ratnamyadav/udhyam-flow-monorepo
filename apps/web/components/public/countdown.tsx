'use client';

import { useEffect, useState } from 'react';

/** Milliseconds until `until` (0 once passed), ticking every second. Null before mount. */
export function useRemaining(until: Date | string | null | undefined): number | null {
  const target = until ? new Date(until).getTime() : null;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (target == null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);
  if (target == null || now == null) return null;
  return Math.max(0, target - now);
}

/** "12:05" for 12 minutes 5 seconds. */
export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * "We're holding this time for 12:05 more." Renders nothing until mounted
 * (no server/client clock mismatch) and calls `onExpire` once at zero.
 */
export function HoldCountdown({
  until,
  onExpire,
  className,
}: {
  until: Date | string | null | undefined;
  onExpire?: () => void;
  className?: string;
}) {
  const remaining = useRemaining(until);
  const expired = remaining === 0;
  useEffect(() => {
    if (expired) onExpire?.();
  }, [expired, onExpire]);
  if (remaining == null) return null;
  return (
    <p className={className}>
      {expired ? (
        'The hold on this time has ended.'
      ) : (
        <>
          We’re holding this time for{' '}
          <time className="font-semibold text-ink tabular-nums">{formatRemaining(remaining)}</time>{' '}
          more.
        </>
      )}
    </p>
  );
}
