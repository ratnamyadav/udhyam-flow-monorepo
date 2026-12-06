import { Page, Skeleton } from '@udyamflow/ui';

// Shown inside the shell while a page's server work runs.
export default function AppLoading() {
  return (
    <Page>
      <div role="status" aria-label="Loading" className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-[420px] w-full rounded-[var(--radius-container)]" />
      </div>
    </Page>
  );
}
