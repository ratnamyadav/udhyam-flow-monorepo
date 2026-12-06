// Booking payment words and the rules every owner screen uses to decide
// which actions a booking offers. Status words themselves come from
// BOOKING_STATUS_LABEL / <StatusBadge> in the design system.

import { PAYMENT_STATUS_LABEL, PAYMENT_STATUS_TONE } from '@udyamflow/tokens';

export const PAYMENT_LABEL = PAYMENT_STATUS_LABEL;
export const PAYMENT_TONE = PAYMENT_STATUS_TONE;

/** How staff recorded a desk payment, in words. */
export const PAY_METHOD_LABEL: Record<string, string> = {
  cash: 'Cash',
  upi: 'UPI at the desk',
  card: 'Card at the desk',
  other: 'At the desk',
  stripe: 'Card online',
  cashfree: 'Paid online',
};

export type BookingLike = {
  status: string;
  paymentStatus: string;
  paymentProvider: string | null;
  amountCents: number | null;
  refundedCents: number;
  slotStart: Date;
  slotEnd: Date;
};

/** Payment providers that took the money online (refundable through UdyamFlow). */
export function isOnlinePayment(provider: string | null | undefined) {
  return provider === 'stripe' || provider === 'cashfree';
}

/** A priced booking that still has money to collect at the desk. */
export function owesPayment(b: BookingLike) {
  return (
    !!b.amountCents &&
    (b.paymentStatus === 'unpaid' || b.paymentStatus === 'failed') &&
    (b.status === 'confirmed' || b.status === 'completed' || b.status === 'no_show')
  );
}

/** Paid online and not fully refunded yet. */
export function canRefund(b: BookingLike) {
  return (
    (b.paymentStatus === 'paid' || b.paymentStatus === 'partially_refunded') &&
    isOnlinePayment(b.paymentProvider)
  );
}

export function refundableCents(b: BookingLike) {
  return b.amountCents != null ? Math.max(0, b.amountCents - b.refundedCents) : null;
}

/** Payment shown in lists: "" when there's nothing to say (free booking). */
export function paymentWords(b: BookingLike) {
  if (b.paymentStatus === 'unpaid' && !b.amountCents) return '';
  if (b.paymentStatus === 'paid' && b.paymentProvider && !isOnlinePayment(b.paymentProvider)) {
    return `Paid, ${(PAY_METHOD_LABEL[b.paymentProvider] ?? 'at the desk').toLowerCase()}`;
  }
  return PAYMENT_LABEL[b.paymentStatus] ?? b.paymentStatus;
}

export function durationMin(b: { slotStart: Date; slotEnd: Date }) {
  return Math.round((b.slotEnd.getTime() - b.slotStart.getTime()) / 60_000);
}
