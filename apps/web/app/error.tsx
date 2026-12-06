'use client';

import { Button, Logo } from '@udyamflow/ui';
import Link from 'next/link';
import { useEffect } from 'react';

// Root error boundary: a page threw while rendering.
export default function RootError({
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
    <main id="main" className="grid min-h-dvh place-items-center bg-bg px-4">
      <div className="w-full max-w-[460px]">
        <Logo />
        <h1 className="mt-8 font-display text-3xl font-semibold leading-tight text-ink">
          This page didn't load
        </h1>
        <p className="mt-3 text-base text-ink-mute">
          Something failed on our side while opening it. Try again; if it keeps happening, write to
          support with the code below.
        </p>
        {error.digest ? (
          <p className="mt-3 text-sm text-ink-soft tabular">Code {error.digest}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={reset}>Try again</Button>
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-border-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-mute sm:h-10"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
