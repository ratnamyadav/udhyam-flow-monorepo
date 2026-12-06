'use client';
import { authClient, useListOrganizations } from '@udyamflow/auth/client';
import { FormError, Skeleton, Spinner } from '@udyamflow/ui';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/lib/errors';

// For people in several workspaces: which one the assistant should get.
// Continuing hands the signed OAuth query (from this URL) back to the
// authorize flow, which moves on to the consent page.
export default function PickWorkspacePage() {
  const orgs = useListOrganizations();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(organizationId: string) {
    setBusy(organizationId);
    setError(null);
    const active = await authClient.organization.setActive({ organizationId });
    const res = active.error ? active : await authClient.oauth2.continue({ postLogin: true });
    if (res.error) {
      setError(errorMessage(res.error, 'Something went wrong. Try connecting again.'));
      setBusy(null);
    }
  }

  return (
    <div className="w-full max-w-md">
      <h1 className="font-display text-3xl font-bold leading-tight text-ink [font-stretch:112%]">
        Pick a workspace
      </h1>
      <p className="mb-6 mt-3 text-base text-ink-mute">
        Which business should your assistant work with? You can connect another one later.
      </p>
      {orgs.isPending ? (
        <div role="status" aria-label="Loading your workspaces" className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : (
        <ul className="space-y-2">
          {orgs.data?.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => pick(o.id)}
                aria-busy={busy === o.id || undefined}
                className="flex min-h-14 w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border-strong bg-surface px-4 py-3 text-left hover:bg-surface-mute disabled:opacity-60"
              >
                <span className="text-base font-semibold text-ink">{o.name}</span>
                {busy === o.id ? (
                  <Spinner />
                ) : (
                  <ChevronRight aria-hidden className="size-4 text-ink-soft" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <FormError className="mt-4">{error}</FormError>
    </div>
  );
}
