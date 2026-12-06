// Provider-agnostic shapes for issuing an invoice. Each provider adapter
// (builtin.ts, stripe.ts, freshbooks.ts, zoho.ts) implements `InvoiceAdapter`;
// `issue.ts` owns the DB bookkeeping.
//
// Issuing is split into steps so a failure halfway can't produce a second
// invoice: `find` looks for one an interrupted attempt already created,
// `create` makes it (unsent, unpaid), and `complete` sends it or records the
// payment. issue.ts saves the provider's id between `create` and `complete`,
// so a retry resumes at `complete`, which checks the provider's state first
// and is safe to repeat.

import type { GstBreakdown } from '../gst/tax';

// 'udyamflow' is the built-in GST invoice generator (no third party).
export const INVOICE_PROVIDERS = [
  'none',
  'udyamflow',
  'stripe',
  'freshbooks',
  'zoho_books',
] as const;
export type InvoiceProvider = (typeof INVOICE_PROVIDERS)[number];

export type InvoiceStatus = 'pending' | 'draft' | 'open' | 'paid' | 'void';

// Days the customer has to pay an unpaid invoice.
export const DEFAULT_DUE_DAYS = 7;

export type InvoiceDraft = {
  bookingId: string;
  organizationId: string;
  customer: { name: string; email: string | null; phone: string | null };
  line: { name: string; description: string | null; amountCents: number };
  currency: string;
  // Booking was already paid (via Stripe / Cashfree checkout) — record the
  // payment against the invoice instead of asking the customer to pay again.
  alreadyPaid: { via: string } | null;
  // Email the invoice to the customer from the provider.
  send: boolean;
  dueDays: number;
  // Indian GST treatment, computed once in issue.ts. Providers that
  // understand GST (built-in, Zoho Books) use it; others ignore it.
  tax: {
    gst: GstBreakdown;
    sacCode: string | null;
    supplierGstin: string | null;
    customerGstin: string | null;
  };
};

// A booking payment applied to an invoice in the tenant's accounting tool.
export type InvoicePayment = {
  bookingId: string;
  amountCents: number;
  // Gateway that took the money (`stripe`, `cashfree`, …).
  via: string;
};

export type IssuedInvoice = {
  externalId: string;
  number: string | null;
  status: Exclude<InvoiceStatus, 'pending'>;
  hostedUrl: string | null;
};

// Structural subset of Stripe.Invoice we read. Route handlers and this
// package can resolve different copies of the stripe types, so we don't
// take Stripe.Invoice directly.
export type StripeInvoiceLike = {
  id?: string;
  number: string | null;
  status: string | null;
  hosted_invoice_url?: string | null;
  total: number;
  currency: string;
};

/** An invoice that exists in the provider. `status` is omitted when unknown. */
export type UpstreamInvoice = {
  externalId: string;
  number: string | null;
  hostedUrl: string | null;
  status?: Exclude<InvoiceStatus, 'pending'>;
  /** Provider-side customer id, when the adapter already has it. */
  customerId?: string;
};

export interface InvoiceAdapter {
  /** The invoice an earlier, interrupted attempt created for this booking. */
  find(draft: InvoiceDraft): Promise<UpstreamInvoice | null>;
  /** Creates the invoice. Doesn't email it or record a payment. */
  create(draft: InvoiceDraft): Promise<UpstreamInvoice>;
  /** Sends it or records the payment. Checks provider state; safe to repeat. */
  complete(invoice: UpstreamInvoice, draft: InvoiceDraft): Promise<IssuedInvoice>;
}

/** Our reference on provider invoices, used to find an earlier attempt. */
export function bookingReference(bookingId: string): string {
  return bookingId.slice(-12);
}
