'use client';

import { Page, PageHeader, QueryError } from '@udyamflow/ui';
import { useEffect, useTransition } from 'react';

// A staff page failed to load (usually the database). Keeps the shell, says
// what happened, and retries in place.
export default function StaffError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [retrying, startRetry] = useTransition();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Page>
      <PageHeader title="Something went wrong" />
      <QueryError
        title="This page didn't load"
        message={
          error.digest
            ? `Try again in a moment. If it keeps happening, check the server logs for reference ${error.digest}.`
            : 'Try again in a moment. If it keeps happening, check the server logs.'
        }
        retrying={retrying}
        onRetry={() => startRetry(() => reset())}
      />
    </Page>
  );
}
