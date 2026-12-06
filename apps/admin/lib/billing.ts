// Location billing state for the staff pages. The rules themselves live in
// @udyamflow/api/billing-rules (shared with the booking gate and the owner's
// billing page); this file only maps them to labels.
import { billingAccessFor } from '@udyamflow/api/billing-rules';

export { BILLING_GRACE_MS, trialEnd } from '@udyamflow/api/billing-rules';

export type BillingState = ReturnType<typeof billingAccessFor>['state'];

export function billingState(...args: Parameters<typeof billingAccessFor>) {
  const { state, paidUntil } = billingAccessFor(...args);
  return { state, paidUntil };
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
