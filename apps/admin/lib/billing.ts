// Location billing state, mirrored from packages/api/src/billing/service.ts
// (`trialEnd`, `billingAccessFor`), which the api package doesn't export.
// Keep in step with it; see the report on moving this into @udyamflow/api.

type SubscriptionStatus =
  | 'initializing'
  | 'pending'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'expired';

const GRACE_MS = 3 * 24 * 60 * 60_000;
const RENEWING: ReadonlySet<SubscriptionStatus> = new Set(['active', 'past_due']);

// Free trial: six calendar months from the organization's creation (UTC),
// clamped to the month's last day like the api's cycleEnd().
export function trialEnd(createdAt: Date): Date {
  const end = new Date(createdAt);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 6);
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, last));
  return end;
}

export type BillingState = 'trial' | 'paid' | 'grace' | 'none';

export function billingState(
  trialUntil: Date,
  subscriptions: { status: SubscriptionStatus; paidUntil: Date | null }[],
  now = new Date(),
): { state: BillingState; paidUntil: Date } {
  let paid = trialUntil.getTime();
  let grace = Number.NEGATIVE_INFINITY;
  for (const sub of subscriptions) {
    const subPaid = sub.paidUntil?.getTime() ?? Number.NEGATIVE_INFINITY;
    paid = Math.max(paid, subPaid);
    if (RENEWING.has(sub.status))
      grace = Math.max(grace, Math.max(subPaid, trialUntil.getTime()) + GRACE_MS);
  }
  const t = now.getTime();
  const paidUntil = new Date(paid);
  if (t >= Math.max(paid, grace)) return { state: 'none', paidUntil };
  return {
    state: t < trialUntil.getTime() ? 'trial' : t < paid ? 'paid' : 'grace',
    paidUntil,
  };
}

export const BILLING_LABEL: Record<
  BillingState,
  { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }
> = {
  trial: { label: 'Free trial', tone: 'neutral' },
  paid: { label: 'Paying', tone: 'success' },
  grace: { label: 'Payment overdue', tone: 'warning' },
  none: { label: 'Bookings paused', tone: 'danger' },
};
