import { Skeleton } from '@udyamflow/ui';

/** Suspense fallback for the auth pages: the shape of the form, no text. */
export function AuthFallback() {
  return (
    <div role="status" aria-label="Loading" className="w-full max-w-md space-y-4">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="mt-6 h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
