// Zoho Books client — GST-native accounting popular with Indian SMBs.
// Only the calls invoicing needs, over fetch with an injectable impl.
//
// Zoho is multi-data-centre: a user's account lives on accounts.zoho.in /
// .com / .eu / …, the OAuth callback tells us which (`accounts-server`),
// and the token response tells us the API host (`api_domain`, e.g.
// https://www.zohoapis.in). Both are persisted per connection.
//
// Access tokens last 1h; the refresh token is long-lived and NOT rotated
// on refresh (unlike FreshBooks). Every Books call needs `organization_id`.

import { env } from '../env';
import { providerSignal } from '../lib/timeouts';
import { isoDate } from './money';
import {
  bookingReference,
  type InvoiceAdapter,
  type InvoiceDraft,
  type InvoicePayment,
  type IssuedInvoice,
  type UpstreamInvoice,
} from './types';

type FetchLike = typeof fetch;

export const ZOHO_SCOPES = [
  'ZohoBooks.contacts.CREATE',
  'ZohoBooks.contacts.READ',
  'ZohoBooks.invoices.CREATE',
  'ZohoBooks.invoices.READ',
  'ZohoBooks.invoices.UPDATE',
  'ZohoBooks.customerpayments.CREATE',
  'ZohoBooks.settings.READ',
];

export class ZohoError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ZohoError';
  }
}

export function zohoConfig() {
  const clientId = env.ZOHO_CLIENT_ID;
  const clientSecret = env.ZOHO_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  const appUrl = env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  return {
    clientId,
    clientSecret,
    // Where consent starts. Defaults to the India DC; with multi-DC enabled
    // on the Zoho client, users on other DCs are redirected correctly.
    accountsUrl: env.ZOHO_ACCOUNTS_URL ?? 'https://accounts.zoho.in',
    redirectUri: `${appUrl}/api/integrations/zoho/callback`,
  };
}

// Only ever talk to Zoho hosts — `accounts-server` arrives as a query param
// on our callback, so it's attacker-controllable.
export function isZohoHost(url: string, kind: 'accounts' | 'api'): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const re =
      kind === 'accounts'
        ? /^accounts\.zoho\.(com|in|eu|com\.au|jp|ca|sa|uk|com\.cn)$/
        : /^www\.zohoapis\.(com|in|eu|com\.au|jp|ca|sa|uk|com\.cn)$/;
    return re.test(u.hostname);
  } catch {
    return false;
  }
}

export function zohoAuthorizeUrl(args: {
  accountsUrl: string;
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    scope: ZOHO_SCOPES.join(','),
    client_id: args.clientId,
    response_type: 'code',
    redirect_uri: args.redirectUri,
    access_type: 'offline',
    // Force consent so Zoho issues a refresh token even on reconnect.
    prompt: 'consent',
    state: args.state,
  });
  return `${args.accountsUrl}/oauth/v2/auth?${params.toString()}`;
}

export type ZohoTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  apiDomain: string;
};

export async function exchangeZohoToken(
  args: {
    accountsUrl: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  } & ({ code: string } | { refreshToken: string }),
  fetchImpl: FetchLike = fetch,
): Promise<ZohoTokens> {
  if (!isZohoHost(args.accountsUrl, 'accounts')) throw new Error('Unexpected Zoho accounts host');
  const params = new URLSearchParams({
    client_id: args.clientId,
    client_secret: args.clientSecret,
    redirect_uri: args.redirectUri,
    ...('code' in args
      ? { grant_type: 'authorization_code', code: args.code }
      : { grant_type: 'refresh_token', refresh_token: args.refreshToken }),
  });
  const res = await fetchImpl(`${args.accountsUrl}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
    signal: providerSignal(),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    api_domain?: string;
    error?: string;
  };
  // Zoho reports some OAuth errors with HTTP 200 + `{ error }`.
  if (!res.ok || json.error || !json.access_token) {
    throw new ZohoError(res.status, `Zoho token exchange failed: ${json.error ?? res.status}`);
  }
  const apiDomain = json.api_domain ?? 'https://www.zohoapis.in';
  if (!isZohoHost(apiDomain, 'api')) throw new Error('Unexpected Zoho API host');
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresAt: new Date(Date.now() + (json.expires_in ?? 3600) * 1000),
    apiDomain,
  };
}

type ZohoTax = {
  tax_id: string;
  tax_name?: string;
  tax_percentage: number;
  tax_type?: string; // 'tax' | 'tax_group'
  tax_specification?: string; // 'cgst' | 'sgst' | 'igst' | …
};

// Zoho India models intra-state GST as a tax *group* (CGST+SGST) and
// inter-state as a single IGST tax, at the same combined percentage.
export function pickZohoTax(taxes: ZohoTax[], rateBps: number, interState: boolean): string | null {
  const pct = rateBps / 100;
  const match = taxes.find(
    (t) =>
      Math.abs(t.tax_percentage - pct) < 0.001 &&
      (interState ? t.tax_specification === 'igst' : t.tax_type === 'tax_group'),
  );
  return match?.tax_id ?? null;
}

function zohoStatus(s: string): IssuedInvoice['status'] {
  if (s === 'draft') return 'draft';
  if (s === 'paid') return 'paid';
  if (s === 'void') return 'void';
  return 'open'; // sent, viewed, overdue, unpaid, partially_paid
}

const PAYMENT_MODE: Record<string, string> = {
  stripe: 'creditcard',
  cashfree: 'banktransfer',
  // Taken at the desk (booking.markPaid).
  cash: 'cash',
  upi: 'banktransfer',
  card: 'creditcard',
};

export class ZohoBooksClient {
  constructor(
    private readonly accessToken: string,
    private readonly apiDomain: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {
    if (!isZohoHost(apiDomain, 'api')) throw new Error('Unexpected Zoho API host');
  }

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    organizationId: string | null,
    body?: unknown,
    query: Record<string, string> = {},
  ): Promise<T> {
    const q = new URLSearchParams({
      ...(organizationId ? { organization_id: organizationId } : {}),
      ...query,
    });
    const qs = q.toString();
    const res = await this.fetchImpl(`${this.apiDomain}/books/v3${path}${qs ? `?${qs}` : ''}`, {
      method,
      headers: {
        Authorization: `Zoho-oauthtoken ${this.accessToken}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: providerSignal(),
    });
    const json = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
    // Books returns `code: 0` on success, non-zero with a message otherwise.
    if (!res.ok || (typeof json.code === 'number' && json.code !== 0)) {
      throw new ZohoError(res.status, json.message ?? `Zoho Books ${method} ${path} failed`);
    }
    return json as T;
  }

  async listOrganizations(): Promise<
    Array<{ organizationId: string; name: string; currency: string }>
  > {
    const json = await this.call<{
      organizations?: Array<{ organization_id: string; name: string; currency_code: string }>;
    }>('GET', '/organizations', null);
    return (json.organizations ?? []).map((o) => ({
      organizationId: String(o.organization_id),
      name: o.name,
      currency: o.currency_code,
    }));
  }

  async findOrCreateContact(orgId: string, draft: InvoiceDraft): Promise<string> {
    const { name, email, phone } = draft.customer;
    if (email) {
      const found = await this.call<{ contacts?: Array<{ contact_id: string }> }>(
        'GET',
        '/contacts',
        orgId,
        undefined,
        { email },
      );
      if (found.contacts?.[0]) return String(found.contacts[0].contact_id);
    }
    const gstin = draft.tax.customerGstin;
    const [first, ...rest] = name.trim().split(/\s+/);
    const created = await this.call<{ contact: { contact_id: string } }>(
      'POST',
      '/contacts',
      orgId,
      {
        contact_name: name,
        contact_type: 'customer',
        customer_sub_type: gstin ? 'business' : 'individual',
        ...(gstin
          ? { gst_treatment: 'business_gst', gst_no: gstin }
          : { gst_treatment: 'consumer' }),
        contact_persons: [
          {
            first_name: first ?? name,
            last_name: rest.join(' '),
            email: email ?? undefined,
            mobile: phone ?? undefined,
            is_primary_contact: true,
          },
        ],
      },
    );
    return String(created.contact.contact_id);
  }

  async listTaxes(orgId: string): Promise<ZohoTax[]> {
    const json = await this.call<{ taxes?: ZohoTax[] }>('GET', '/settings/taxes', orgId);
    return json.taxes ?? [];
  }

  /** find → create → complete in one go (see InvoiceAdapter). */
  async issueInvoice(orgId: string, draft: InvoiceDraft, now = new Date()): Promise<IssuedInvoice> {
    const adapter = this.adapter(orgId, now);
    const inv = (await adapter.find(draft)) ?? (await adapter.create(draft));
    return adapter.complete(inv, draft);
  }

  adapter(orgId: string, now = new Date()): InvoiceAdapter {
    return {
      find: (draft) => this.findInvoice(orgId, draft),
      create: (draft) => this.createInvoice(orgId, draft, now),
      complete: (inv, draft) => this.completeInvoice(orgId, inv, draft, now),
    };
  }

  async findInvoice(orgId: string, draft: InvoiceDraft): Promise<UpstreamInvoice | null> {
    const ref = bookingReference(draft.bookingId);
    const json = await this.call<{
      invoices?: Array<{
        invoice_id: string;
        invoice_number?: string;
        status: string;
        reference_number?: string;
        customer_id?: string;
        invoice_url?: string;
      }>;
    }>('GET', '/invoices', orgId, undefined, { reference_number: ref });
    const hit = (json.invoices ?? []).find(
      (i) => i.reference_number === ref && i.status !== 'void',
    );
    if (!hit) return null;
    return {
      externalId: String(hit.invoice_id),
      number: hit.invoice_number ?? null,
      hostedUrl: hit.invoice_url ?? null,
      status: zohoStatus(hit.status),
      ...(hit.customer_id ? { customerId: String(hit.customer_id) } : {}),
    };
  }

  async createInvoice(
    orgId: string,
    draft: InvoiceDraft,
    now = new Date(),
  ): Promise<UpstreamInvoice> {
    const contactId = await this.findOrCreateContact(orgId, draft);
    const { gst, sacCode } = draft.tax;
    const taxId =
      gst.documentType === 'tax_invoice'
        ? pickZohoTax(await this.listTaxes(orgId), gst.rateBps, gst.interState)
        : null;
    if (gst.documentType === 'tax_invoice' && !taxId) {
      throw new ZohoError(
        422,
        `No GST ${gst.rateBps / 100}% ${gst.interState ? 'IGST tax' : 'tax group'} found in Zoho Books — create it under Settings → Taxes`,
      );
    }

    // Emailing on create saves a call; already-paid invoices get the payment
    // receipt instead.
    const send = draft.send && !draft.alreadyPaid && !!draft.customer.email;
    const due = new Date(now.getTime() + draft.dueDays * 24 * 60 * 60 * 1000);
    const created = await this.call<{
      invoice: { invoice_id: string; invoice_number: string; status: string; invoice_url?: string };
    }>(
      'POST',
      '/invoices',
      orgId,
      {
        customer_id: contactId,
        date: isoDate(now),
        due_date: isoDate(due),
        reference_number: bookingReference(draft.bookingId),
        // Our prices are GST-inclusive — let Zoho back the tax out.
        is_inclusive_tax: true,
        line_items: [
          {
            name: draft.line.name,
            description: draft.line.description ?? '',
            rate: draft.line.amountCents / 100,
            quantity: 1,
            ...(taxId ? { tax_id: taxId } : {}),
            ...(sacCode ? { hsn_or_sac: sacCode } : {}),
          },
        ],
      },
      { send: String(send) },
    );
    const inv = created.invoice;
    return {
      externalId: String(inv.invoice_id),
      number: inv.invoice_number ?? null,
      hostedUrl: inv.invoice_url ?? null,
      status: send ? 'open' : 'draft',
      customerId: contactId,
    };
  }

  async completeInvoice(
    orgId: string,
    found: UpstreamInvoice,
    draft: InvoiceDraft,
    now = new Date(),
  ): Promise<IssuedInvoice> {
    let inv = found;
    if (!inv.status || !inv.customerId) {
      const { invoice } = await this.call<{
        invoice: {
          customer_id: string;
          status: string;
          invoice_number?: string;
          invoice_url?: string;
        };
      }>('GET', `/invoices/${found.externalId}`, orgId);
      inv = {
        ...found,
        number: found.number ?? invoice.invoice_number ?? null,
        hostedUrl: found.hostedUrl ?? invoice.invoice_url ?? null,
        status: zohoStatus(invoice.status),
        customerId: String(invoice.customer_id),
      };
    }
    let status = inv.status!;
    if (status === 'void') throw new ZohoError(409, 'This invoice was voided in Zoho Books');

    if (draft.alreadyPaid) {
      if (status !== 'paid') {
        await this.recordPayment(
          orgId,
          inv.externalId,
          {
            bookingId: draft.bookingId,
            amountCents: draft.line.amountCents,
            via: draft.alreadyPaid.via,
          },
          { customerId: inv.customerId!, sent: status !== 'draft', now },
        );
        status = 'paid';
      }
    } else if (draft.send && draft.customer.email && status === 'draft') {
      // Created unsent by an earlier attempt: email it now.
      await this.call('POST', `/invoices/${inv.externalId}/email`, orgId, {
        to_mail_ids: [draft.customer.email],
      });
      status = 'open';
    }
    return { externalId: inv.externalId, number: inv.number, status, hostedUrl: inv.hostedUrl };
  }

  // Applies a booking payment to an invoice. Pass what's already known about
  // the invoice to skip looking it up; otherwise it is fetched.
  async recordPayment(
    orgId: string,
    invoiceId: string,
    payment: InvoicePayment,
    known: { customerId: string; sent: boolean; now?: Date } | null = null,
  ): Promise<void> {
    let customerId = known?.customerId;
    let sent = known?.sent;
    if (!customerId || sent === undefined) {
      const { invoice } = await this.call<{ invoice: { customer_id: string; status: string } }>(
        'GET',
        `/invoices/${invoiceId}`,
        orgId,
      );
      // Already settled (a retried webhook, or an earlier attempt): don't pay twice.
      if (invoice.status === 'paid' || invoice.status === 'partially_paid') return;
      customerId = String(invoice.customer_id);
      sent = invoice.status !== 'draft';
    }
    // Payments can only be applied to sent invoices.
    if (!sent) await this.call('POST', `/invoices/${invoiceId}/status/sent`, orgId);
    const amount = payment.amountCents / 100;
    await this.call('POST', '/customerpayments', orgId, {
      customer_id: customerId,
      payment_mode: PAYMENT_MODE[payment.via] ?? 'others',
      amount,
      date: isoDate(known?.now ?? new Date()),
      reference_number: payment.bookingId.slice(-12),
      description: `Paid via ${payment.via} (UdyamFlow)`,
      invoices: [{ invoice_id: invoiceId, amount_applied: amount }],
    });
  }
}
