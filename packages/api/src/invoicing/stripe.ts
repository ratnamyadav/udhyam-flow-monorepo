// Built-in invoicing via Stripe Invoicing, issued on the tenant's own
// Connect account (`stripeAccount` request option) so the invoice carries
// their branding and payouts. No extra signup for the tenant — if they've
// connected Stripe for checkout, they have invoicing.
//
// Two paths create Stripe invoices:
//   1. Checkout with `invoice_creation` (payment.ts) — Stripe generates a
//      paid invoice for the checkout; the webhook records it via
//      `recordStripeInvoice`. This is the preferred path for card payments.
//   2. `issueStripeInvoice` below — for manual invoices, unpaid bookings, or
//      bookings paid through another gateway (Cashfree), which we mark
//      `paid_out_of_band`.

import type Stripe from 'stripe';
import type { InvoiceAdapter, InvoiceDraft, IssuedInvoice, UpstreamInvoice } from './types';

export function mapStripeInvoiceStatus(s: string | null): IssuedInvoice['status'] {
  switch (s) {
    case 'paid':
      return 'paid';
    case 'void':
    case 'uncollectible':
      return 'void';
    case 'open':
      return 'open';
    default:
      return 'draft';
  }
}

function lineDescription(draft: InvoiceDraft): string {
  return draft.line.description
    ? `${draft.line.name} — ${draft.line.description}`
    : draft.line.name;
}

async function findCustomer(
  stripe: Stripe,
  opts: Stripe.RequestOptions,
  email: string | null,
): Promise<string | null> {
  if (!email) return null;
  const existing = await stripe.customers.list({ email, limit: 1 }, opts);
  return existing.data[0]?.id ?? null;
}

async function findOrCreateCustomer(
  stripe: Stripe,
  opts: Stripe.RequestOptions,
  draft: InvoiceDraft,
): Promise<string> {
  const found = await findCustomer(stripe, opts, draft.customer.email);
  if (found) return found;
  const { name, email, phone } = draft.customer;
  const created = await stripe.customers.create(
    {
      name,
      email: email ?? undefined,
      phone: phone ?? undefined,
      metadata: { organizationId: draft.organizationId },
    },
    // A retry within Stripe's 24h key window reuses the same customer.
    { ...opts, idempotencyKey: `uf-cus-${draft.bookingId}` },
  );
  return created.id;
}

type StripeInvoice = Stripe.Invoice;

function upstream(inv: StripeInvoice): UpstreamInvoice {
  return {
    externalId: inv.id!,
    number: inv.number ?? null,
    hostedUrl: inv.hosted_invoice_url ?? null,
    status: mapStripeInvoiceStatus(inv.status),
    customerId: typeof inv.customer === 'string' ? inv.customer : (inv.customer?.id ?? undefined),
  };
}

export function stripeInvoiceAdapter(stripe: Stripe, stripeAccount: string): InvoiceAdapter {
  const opts: Stripe.RequestOptions = { stripeAccount };
  // Invoices `create` just made (lines added, still draft): no need to re-read.
  const fresh = new WeakSet<UpstreamInvoice>();

  // Must have an email to send, so check before creating anything.
  const assertSendable = (draft: InvoiceDraft) => {
    // Stripe can only email (send_invoice) to a customer with an email.
    // Already-paid invoices don't need sending, so they can go without.
    if (!draft.alreadyPaid && !draft.customer.email) {
      throw new Error('Customer needs an email address before Stripe can send them an invoice');
    }
  };

  return {
    async find(draft) {
      assertSendable(draft);
      // Without an email there's no customer to list by; the idempotency keys
      // in `create` cover retries within 24h instead.
      const customer = await findCustomer(stripe, opts, draft.customer.email);
      if (!customer) return null;
      const list = await stripe.invoices.list({ customer, limit: 20 }, opts);
      const hit = list.data.find(
        (i) => i.metadata?.bookingId === draft.bookingId && i.status !== 'void',
      );
      return hit ? upstream(hit) : null;
    },

    async create(draft) {
      assertSendable(draft);
      const customer = await findOrCreateCustomer(stripe, opts, draft);
      const metadata = { bookingId: draft.bookingId, organizationId: draft.organizationId };
      const collection = draft.alreadyPaid ? 'charge' : 'send';
      const created = await stripe.invoices.create(
        {
          customer,
          currency: draft.currency.toLowerCase(),
          // Paid invoices use charge_automatically + auto_advance:false so
          // finalizing never tries to charge; we mark them paid out of band.
          ...(draft.alreadyPaid
            ? { collection_method: 'charge_automatically' as const }
            : { collection_method: 'send_invoice' as const, days_until_due: draft.dueDays }),
          auto_advance: false,
          pending_invoice_items_behavior: 'exclude',
          metadata,
        },
        { ...opts, idempotencyKey: `uf-inv-${draft.bookingId}-${collection}` },
      );
      const invoiceId = created.id!;
      await addLine(invoiceId, customer, draft);
      const made: UpstreamInvoice = {
        externalId: invoiceId,
        number: null,
        hostedUrl: null,
        status: 'draft',
        customerId: customer,
      };
      fresh.add(made);
      return made;
    },

    async complete(found, draft) {
      const invoiceId = found.externalId;
      let inv: StripeInvoice | null = null;
      let status = found.status;
      if (!fresh.has(found)) {
        inv = await stripe.invoices.retrieve(invoiceId, {}, opts);
        status = mapStripeInvoiceStatus(inv.status);
      }
      if (status === 'void') throw new Error('This invoice was voided in Stripe');

      if (status === 'draft') {
        // An interrupted attempt may have stopped before adding the line.
        if (inv && inv.total === 0) {
          await addLine(invoiceId, upstream(inv).customerId!, draft);
        }
        inv = await stripe.invoices.finalizeInvoice(invoiceId, { auto_advance: false }, opts);
        status = mapStripeInvoiceStatus(inv.status);
      }
      if (draft.alreadyPaid && status === 'open') {
        inv = await stripe.invoices.pay(invoiceId, { paid_out_of_band: true }, opts);
      } else if (!draft.alreadyPaid && draft.send && status === 'open') {
        // We only get here before our row records it as sent: either fresh,
        // or an earlier attempt failed at or before this step. At worst (the
        // send went through but its response was lost) the customer gets
        // the email twice, never a second invoice.
        inv = await stripe.invoices.sendInvoice(invoiceId, {}, opts);
      }
      return {
        externalId: invoiceId,
        number: inv?.number ?? found.number,
        status: inv ? mapStripeInvoiceStatus(inv.status) : status!,
        hostedUrl: inv?.hosted_invoice_url ?? found.hostedUrl,
      };
    },
  };

  async function addLine(invoiceId: string, customer: string, draft: InvoiceDraft) {
    await stripe.invoiceItems.create(
      {
        customer,
        invoice: invoiceId,
        amount: draft.line.amountCents,
        currency: draft.currency.toLowerCase(),
        description: lineDescription(draft),
        metadata: { bookingId: draft.bookingId, organizationId: draft.organizationId },
      },
      { ...opts, idempotencyKey: `uf-ii-${invoiceId}` },
    );
  }
}

/** find → create → complete in one go (see InvoiceAdapter). */
export async function issueStripeInvoice(
  stripe: Stripe,
  stripeAccount: string,
  draft: InvoiceDraft,
): Promise<IssuedInvoice> {
  const adapter = stripeInvoiceAdapter(stripe, stripeAccount);
  const inv = (await adapter.find(draft)) ?? (await adapter.create(draft));
  return adapter.complete(inv, draft);
}
