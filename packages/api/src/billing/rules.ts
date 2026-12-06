// Pure billing rules for location subscriptions: the free trial, the grace
// period, and whether a location can take bookings. No provider imports, so
// the admin app can use them without pulling in Stripe or Cashfree.
import type { schema } from '@udyamflow/db';
import { cycleEnd } from '../memberships/credits';

type SubscriptionStatus = (typeof schema.locationSubscription.$inferSelect)['status'];

// Free trial: six calendar months from the workspace's creation (UTC).
export const trialEnd = (createdAt: Date) => cycleEnd(createdAt, 'month', 6);

// Renewals are confirmed by provider webhooks some time after the period
// ends (Stripe finalizes renewal invoices ~1h late and retries failures;
// Cashfree debits settle hours to days later). Renewing subscriptions keep
// access this long past `paidUntil` so locations don't go dark meanwhile.
export const BILLING_GRACE_MS = 3 * 24 * 60 * 60_000;

// Statuses that are still expected to renew, and so earn the grace period.
// Cancelled/expired rows keep access only until `paidUntil`.
const RENEWING: ReadonlySet<SubscriptionStatus> = new Set(['active', 'past_due']);

export type BillingAccess = {
  // trial: free period; paid: inside a paid period; grace: renewal overdue
  // but still accepting bookings; none: bookings paused.
  state: 'trial' | 'paid' | 'grace' | 'none';
  // End of the paid (or free) period, ignoring grace.
  paidUntil: Date;
  // When new bookings pause. Null once they have.
  accessUntil: Date | null;
};

// Pure access rule shared by the booking gate and the billing page. The
// trial counts as the first paid period: a location with a renewing
// subscription gets the grace after trial end too (covering the first
// charge), but a location with no subscription stops at trial end.
export function billingAccessFor(
  trialUntil: Date,
  subscriptions: { status: SubscriptionStatus; paidUntil: Date | null }[],
  now = new Date(),
): BillingAccess {
  let paid = trialUntil.getTime();
  let grace = Number.NEGATIVE_INFINITY;
  for (const sub of subscriptions) {
    const subPaid = sub.paidUntil?.getTime() ?? Number.NEGATIVE_INFINITY;
    paid = Math.max(paid, subPaid);
    if (RENEWING.has(sub.status))
      grace = Math.max(grace, Math.max(subPaid, trialUntil.getTime()) + BILLING_GRACE_MS);
  }
  const t = now.getTime();
  const accessUntil = Math.max(paid, grace);
  const paidUntil = new Date(paid);
  if (t >= accessUntil) return { state: 'none', paidUntil, accessUntil: null };
  return {
    state: t < trialUntil.getTime() ? 'trial' : t < paid ? 'paid' : 'grace',
    paidUntil,
    accessUntil: new Date(accessUntil),
  };
}
