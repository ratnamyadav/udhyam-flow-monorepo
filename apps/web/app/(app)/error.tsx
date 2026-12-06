'use client';

import { Button, buttonVariants, Page } from '@udyamflow/ui';
import Link from 'next/link';
import { useEffect } from 'react';

// A page inside the signed-in app threw while rendering. The shell (rail,
// workspace, account) stays usable around it.
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Page width="narrow">
      <div role="alert" className="max-w-[52ch] py-10">
        <h1 className="font-display text-2xl font-semibold text-ink">This page didn't open</h1>
        <p className="mt-2 text-base text-ink-mute">
          Something failed while loading it. Your bookings and settings are safe. Try again, and if
          it keeps happening, write to support with the code below.
        </p>
        {error.digest ? (
          <p className="mt-2 text-sm text-ink-soft tabular-nums">Code {error.digest}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={reset}>Try again</Button>
          <Link href="/dashboard" className={buttonVariants({ variant: 'outline' })}>
            Go to today
          </Link>
        </div>
      </div>
    </Page>
  );
}
