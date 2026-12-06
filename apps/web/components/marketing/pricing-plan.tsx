'use client';

import { formatMoney } from '@udyamflow/tokens';
import { buttonVariants, Segmented } from '@udyamflow/ui';
import { Check, Minus, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

export type Region = 'IN' | 'GLOBAL';

const PRICE: Record<
  Region,
  { cents: number; currency: 'INR' | 'USD'; pays: string; other: string }
> = {
  IN: {
    cents: 29900,
    currency: 'INR',
    pays: 'Paid monthly by UPI Autopay or eNACH.',
    other: 'Outside India: $10 per location a month, by card.',
  },
  GLOBAL: {
    cents: 1000,
    currency: 'USD',
    pays: 'Paid monthly by card.',
    other: 'In India: ₹299 per location a month, by UPI Autopay or eNACH.',
  },
};

const INCLUDED = [
  'Unlimited bookings and team members',
  'Your own booking page, colours and logo',
  'All six profession templates',
  'Online payments by UPI or card (Cashfree or Stripe)',
  'Email confirmations with a change-or-cancel link',
  'WhatsApp and SMS confirmations and reminders',
  'GST invoices, Zoho Books, FreshBooks or Stripe Invoicing',
  'GST CSV and TallyPrime export',
  'Memberships with UPI Autopay (India)',
  'Phone app for Android and iPhone',
];

function guessRegion(): Region | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IN';
    if (tz) return 'GLOBAL';
  } catch {}
  return null;
}

export function PricingPlan({ initialRegion }: { initialRegion: Region }) {
  const [region, setRegion] = useState<Region>(initialRegion);
  const [locations, setLocations] = useState(1);
  const touched = useRef(false);

  // The server guessed from the request; the browser's timezone is a better
  // signal, unless the visitor already picked.
  useEffect(() => {
    const g = guessRegion();
    if (g && !touched.current) setRegion(g);
  }, []);

  const p = PRICE[region];
  const fmt = (cents: number) =>
    formatMoney(cents, p.currency, { locale: p.currency === 'INR' ? 'en-IN' : 'en-US' });

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="text-sm text-ink-mute">
          Show prices for
        </span>
        <Segmented<Region>
          label="Show prices for"
          value={region}
          onChange={(r) => {
            touched.current = true;
            setRegion(r);
          }}
          options={[
            { value: 'IN', label: 'India (₹)' },
            { value: 'GLOBAL', label: 'Elsewhere ($)' },
          ]}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-[var(--radius-container)] border border-border bg-surface p-5 sm:p-7">
          <h2 className="font-display text-xl font-semibold text-ink">
            One plan, priced by location
          </h2>
          <ol className="mt-6 space-y-0">
            <li className="relative border-l-2 border-ink pb-6 pl-6">
              <span aria-hidden className="absolute -left-[7px] top-1 size-3 rounded-full bg-ink" />
              <p className="font-display text-lg font-semibold text-ink">
                The day you create your workspace
              </p>
              <p className="mt-1 text-base text-ink-mute">
                Your 6 free months start. No card needed to begin.
              </p>
            </li>
            <li className="relative border-l-2 border-dashed border-border-strong pb-6 pl-6">
              <p className="font-display text-lg font-semibold text-ink">Months 1 to 6</p>
              <p className="mt-1 text-base text-ink-mute">
                Every feature, every location:{' '}
                <span className="font-display font-semibold tabular-nums text-ink">{fmt(0)}</span>.
              </p>
            </li>
            <li className="relative border-l-2 border-brand pl-6">
              <span
                aria-hidden
                className="absolute -left-[7px] top-1 size-3 rounded-full bg-brand"
              />
              <p className="font-display text-lg font-semibold text-ink">From month 7</p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-3xl font-bold tabular-nums text-ink">
                  {fmt(p.cents)}
                </span>
                <span className="text-base text-ink-mute">per location a month</span>
              </p>
              <p className="mt-1 text-sm text-ink-mute">{p.pays}</p>
              <p className="mt-1 text-sm text-ink-soft">{p.other}</p>
            </li>
          </ol>

          <div className="mt-8 rounded-[var(--radius-control)] bg-surface-mute p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span id="loc-count" className="text-sm font-medium text-ink">
                  Locations
                </span>
                <div className="flex items-center rounded-[var(--radius-control)] border border-border-strong bg-surface">
                  <button
                    type="button"
                    aria-label="One fewer location"
                    disabled={locations <= 1}
                    onClick={() => setLocations((n) => Math.max(1, n - 1))}
                    className="grid size-11 place-items-center text-ink disabled:text-ink-soft sm:size-10"
                  >
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <output
                    aria-labelledby="loc-count"
                    aria-live="polite"
                    className="w-8 text-center font-display text-lg font-semibold tabular-nums text-ink"
                  >
                    {locations}
                  </output>
                  <button
                    type="button"
                    aria-label="One more location"
                    disabled={locations >= 20}
                    onClick={() => setLocations((n) => Math.min(20, n + 1))}
                    className="grid size-11 place-items-center text-ink disabled:text-ink-soft sm:size-10"
                  >
                    <Plus className="size-4" aria-hidden />
                  </button>
                </div>
              </div>
              <p className="text-sm text-ink-mute" aria-live="polite">
                From month 7:{' '}
                <span className="font-display text-lg font-semibold tabular-nums text-ink">
                  {fmt(p.cents * locations)}
                </span>{' '}
                a month
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/sign-up" className={buttonVariants({ variant: 'brand', size: 'lg' })}>
              Start free
            </Link>
            <p className="text-sm text-ink-soft">These are launch prices.</p>
          </div>
        </div>

        <div className="rounded-[var(--radius-container)] border border-border bg-surface p-5 sm:p-7">
          <h2 className="font-display text-xl font-semibold text-ink">Included from day one</h2>
          <ul className="mt-4 divide-y divide-border">
            {INCLUDED.map((f) => (
              <li key={f} className="flex gap-3 py-2.5 text-base text-ink">
                <Check className="mt-1 size-4 shrink-0 text-success" aria-hidden />
                {f}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-ink-soft">
            Payment providers charge their own fees on what your customers pay. WhatsApp and SMS
            need to be switched on for your workspace.
          </p>
        </div>
      </div>
    </>
  );
}
