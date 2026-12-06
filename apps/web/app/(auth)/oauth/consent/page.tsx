'use client';
import { authClient } from '@udyamflow/auth/client';
import { Button, Checkbox, FormError } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthFallback } from '@/components/auth/auth-fallback';
import { errorMessage } from '@/lib/errors';

// OAuth consent for AI assistants (MCP clients). Reached from
// /api/auth/oauth2/authorize with a signed query; the auth client sends that
// query back with the decision and follows the redirect to the assistant.
export default function ConsentPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <Consent />
    </Suspense>
  );
}

function Consent() {
  const params = useSearchParams();
  const clientId = params.get('client_id') ?? '';
  const requested = (params.get('scope') ?? '').split(' ').filter(Boolean);
  const wantsWrite = requested.includes('workspace:write');
  // Assistants register themselves and pick their own name, so also show
  // where approval sends you: a lookalike "Claude" would point elsewhere.
  const returnHost = (() => {
    try {
      return new URL(params.get('redirect_uri') ?? '').host || null;
    } catch {
      return null;
    }
  })();
  const [clientName, setClientName] = useState<string | null>(null);
  const [allowChanges, setAllowChanges] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const workspace = authClient.useActiveOrganization();

  useEffect(() => {
    if (!clientId) return;
    authClient.oauth2
      .publicClient({ query: { client_id: clientId } })
      .then((res) => setClientName(res.data?.client_name ?? null))
      .catch(() => setClientName(null));
  }, [clientId]);

  async function decide(accept: boolean) {
    setBusy(true);
    setError(null);
    const scope = requested.filter((s) => allowChanges || s !== 'workspace:write').join(' ');
    const res = await authClient.oauth2.consent(accept ? { accept, scope } : { accept });
    // On success the auth client navigates to the assistant.
    if (res.error) {
      setError(errorMessage(res.error, 'Something went wrong. Try connecting again.'));
      setBusy(false);
    }
  }

  const name = clientName ?? 'An AI assistant';
  return (
    <div className="w-full max-w-md">
      <h1 className="font-display text-3xl font-bold leading-tight text-ink [font-stretch:112%]">
        Connect {name} to UdyamFlow?
      </h1>
      <p className="mt-3 text-base text-ink-mute">
        {name} will work in{' '}
        <strong className="font-semibold text-ink">
          {workspace.data?.name ?? 'your workspace'}
        </strong>{' '}
        as you.
      </p>
      {returnHost && (
        <p className="mt-3 rounded-[var(--radius-control)] bg-warning-soft px-3 py-2 text-sm text-ink">
          Approving sends you back to{' '}
          <strong className="break-all font-semibold">{returnHost}</strong>. Only continue if that's
          the assistant you're connecting.
        </p>
      )}
      <ul className="mt-6 space-y-3 text-base text-ink">
        <li className="flex gap-3">
          <Check aria-hidden className="mt-1 size-4 shrink-0 text-success" />
          See your bookings, schedule, customers, team and reports
        </li>
        {wantsWrite && (
          <li>
            <Checkbox
              checked={allowChanges}
              onCheckedChange={setAllowChanges}
              label="Also book, move and cancel appointments, block time off and add customer notes"
            />
          </li>
        )}
      </ul>
      <p className="mt-5 text-sm text-ink-mute">
        It can't issue refunds, change payment settings or manage your team. You can disconnect it
        any time in AI assistant settings.
      </p>
      <FormError className="mt-4">{error}</FormError>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button size="lg" className="flex-1" pending={busy} onClick={() => decide(true)}>
          {busy ? 'Connecting' : `Allow ${name}`}
        </Button>
        <Button size="lg" variant="outline" disabled={busy} onClick={() => decide(false)}>
          Don't connect
        </Button>
      </div>
    </div>
  );
}
