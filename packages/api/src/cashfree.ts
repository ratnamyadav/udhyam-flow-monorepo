import { randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { Cashfree, cashfreeHost, makeCashfree } from './effect/cashfree';
import type { ProviderCallError } from './effect/errors';
import { appHttp } from './effect/http';
import { env } from './env';

// Cashfree PG client: orders, refunds, and Easy Split vendors.
//
// Easy Split is how INR payments reach the *tenant's* bank account instead
// of sitting in the platform's merchant account: each tenant is onboarded as
// a Cashfree "vendor" (bank/UPI + KYC), and every order carries
// `order_splits` so Cashfree settles the tenant's share to them directly.
// Endpoint + field names follow the official cashfree-pg SDK (v6).

type FetchLike = typeof fetch;

// Orders/refunds/vendors all accept this version; bumping it changes
// response shapes, so do it deliberately.
const API_VERSION = '2023-08-01';

export class CashfreeError extends Error {
  constructor(
    readonly status: number,
    message: string,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'CashfreeError';
  }
}

export function cashfreeConfigured(): boolean {
  return !!env.CASHFREE_CLIENT_ID && !!env.CASHFREE_CLIENT_SECRET;
}

export function cashfreeBaseUrl(): string {
  return cashfreeHost(env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox');
}

export function cashfreeCheckoutUrl(paymentSessionId: string): string {
  const host =
    env.CASHFREE_ENV === 'production'
      ? 'https://payments.cashfree.com'
      : 'https://payments-test.cashfree.com';
  return `${host}/order/#${paymentSessionId}`;
}

// Share of each order settled to the tenant. The platform keeps the rest
// (e.g. to recover gateway fees). Default: tenant gets 100%.
export function vendorSplitPercent(): number {
  const fee = Number(env.CASHFREE_PLATFORM_FEE_PERCENT ?? 0);
  if (!Number.isFinite(fee) || fee < 0 || fee >= 100) return 100;
  return Math.round((100 - fee) * 100) / 100;
}

// Cashfree vendor ids: alphanumeric + underscore, ≤50 chars. Derived from
// the org id so it's stable and we never create two vendors per tenant.
export function vendorIdForOrg(organizationId: string): string {
  return `uf_${organizationId.replace(/[^A-Za-z0-9_]/g, '_')}`.slice(0, 50);
}

// Runs a transport effect on a Cashfree built over `fetchImpl` and turns
// typed failures back into CashfreeError — the Promise API callers (and
// tests) rely on. Timeouts and network failures carry status 0.
function runCashfree<T>(
  fetchImpl: FetchLike,
  effect: Effect.Effect<T, ProviderCallError, Cashfree>,
): Promise<T> {
  return Effect.runPromise(
    effect.pipe(
      Effect.provideService(Cashfree, makeCashfree(appHttp({ fetch: fetchImpl }))),
      Effect.mapError(toCashfreeError),
    ),
  );
}

export function toCashfreeError(err: ProviderCallError): CashfreeError {
  return new CashfreeError(err.status ?? 0, err.message, err);
}

export function cashfreeRequestEffect<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  idempotencyKey?: string,
): Effect.Effect<T, ProviderCallError, Cashfree> {
  return Effect.gen(function* () {
    const cf = yield* Cashfree;
    return yield* cf.request<T>({ method, path, body, idempotencyKey, apiVersion: API_VERSION });
  });
}

export function cashfreeRequest<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  fetchImpl: FetchLike = fetch,
  idempotencyKey?: string,
): Promise<T> {
  return runCashfree(fetchImpl, cashfreeRequestEffect<T>(method, path, body, idempotencyKey));
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export type CreateOrderArgs = {
  orderId: string;
  amountPaise: number;
  currency: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  returnUrl: string;
  // Tenant's active Easy Split vendor; omitted → platform settlement.
  vendorId?: string;
  // Stable per-customer id (defaults to the order id).
  customerId?: string;
  // After this the order can't be paid — matches the slot hold.
  expiresAt?: Date;
  idempotencyKey?: string;
};

export function cashfreeCreateOrderEffect(
  args: CreateOrderArgs,
): Effect.Effect<{ paymentSessionId: string }, ProviderCallError, Cashfree> {
  return cashfreeRequestEffect<{ payment_session_id: string }>(
    'POST',
    '/orders',
    {
      order_id: args.orderId,
      order_amount: paiseToRupees(args.amountPaise),
      order_currency: args.currency,
      customer_details: {
        customer_id: args.customerId ?? args.orderId,
        customer_name: args.customerName,
        customer_email: args.customerEmail ?? 'noemail@example.com',
        // Cashfree wants a 10-digit Indian mobile; strip +91 / formatting.
        customer_phone: args.customerPhone?.replace(/\D/g, '').slice(-10) || '0000000000',
      },
      order_meta: { return_url: args.returnUrl },
      ...(args.expiresAt ? { order_expiry_time: args.expiresAt.toISOString() } : {}),
      ...(args.vendorId
        ? { order_splits: [{ vendor_id: args.vendorId, percentage: vendorSplitPercent() }] }
        : {}),
    },
    args.idempotencyKey,
  ).pipe(Effect.map((json) => ({ paymentSessionId: json.payment_session_id })));
}

export function cashfreeCreateOrder(
  args: CreateOrderArgs,
  fetchImpl: FetchLike = fetch,
): Promise<{ paymentSessionId: string }> {
  return runCashfree(fetchImpl, cashfreeCreateOrderEffect(args));
}

export type RefundArgs = {
  orderId: string;
  amountPaise: number;
  // Recover the refund from the vendor's share when the order was split.
  vendorId?: string | null;
  refundId?: string;
};

export function cashfreeRefundEffect(
  args: RefundArgs,
): Effect.Effect<{ id: string; status: string }, ProviderCallError, Cashfree> {
  return Effect.suspend(() => {
    const amount = paiseToRupees(args.amountPaise);
    const vendorAmount = args.vendorId
      ? Math.round(amount * vendorSplitPercent()) / 100
      : undefined;
    const refundId = args.refundId ?? `rfd_${randomUUID().replace(/-/g, '')}`;
    return cashfreeRequestEffect<{ refund_id?: string; refund_status?: string }>(
      'POST',
      `/orders/${encodeURIComponent(args.orderId)}/refunds`,
      {
        refund_amount: amount,
        refund_id: refundId,
        refund_note: 'Refund from UdyamFlow dashboard',
        ...(args.vendorId && vendorAmount
          ? { refund_splits: [{ vendor_id: args.vendorId, amount: vendorAmount }] }
          : {}),
      },
      refundId.slice(4),
    ).pipe(
      Effect.map((result) => ({
        id: result.refund_id ?? refundId,
        status: result.refund_status ?? 'PENDING',
      })),
    );
  });
}

export function cashfreeRefund(
  args: RefundArgs,
  fetchImpl: FetchLike = fetch,
): Promise<{ id: string; status: string }> {
  return runCashfree(fetchImpl, cashfreeRefundEffect(args));
}

// A refund previously posted for this order, or null if Cashfree has none
// with that id. Lets a retry reconcile instead of posting blind.
export function cashfreeGetRefundEffect(
  orderId: string,
  refundId: string,
): Effect.Effect<{ id: string; status: string } | null, ProviderCallError, Cashfree> {
  return cashfreeRequestEffect<{ refund_id?: string; refund_status?: string }>(
    'GET',
    `/orders/${encodeURIComponent(orderId)}/refunds/${encodeURIComponent(refundId)}`,
  ).pipe(
    Effect.map((result): { id: string; status: string } | null => ({
      id: result.refund_id ?? refundId,
      status: result.refund_status ?? 'PENDING',
    })),
    Effect.catchTag('ProviderRejected', (err) =>
      err.status === 404 ? Effect.succeed(null) : Effect.fail(err),
    ),
  );
}

export function cashfreeGetRefund(
  orderId: string,
  refundId: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ id: string; status: string } | null> {
  return runCashfree(fetchImpl, cashfreeGetRefundEffect(orderId, refundId));
}

export type VendorPayout =
  | { kind: 'bank'; accountHolder: string; accountNumber: string; ifsc: string }
  | { kind: 'upi'; accountHolder: string; vpa: string };

export type VendorInput = {
  vendorId: string;
  name: string;
  email: string;
  phone: string;
  payout: VendorPayout;
  kyc: { accountType: string; businessType: string; pan: string; gstin?: string };
};

export type VendorState = { vendorId: string; status: string; remarks: string | null };

export function buildVendorPayload(v: VendorInput) {
  return {
    vendor_id: v.vendorId,
    status: 'ACTIVE',
    name: v.name,
    email: v.email,
    phone: v.phone,
    verify_account: true,
    dashboard_access: false,
    ...(v.payout.kind === 'bank'
      ? {
          bank: {
            account_holder: v.payout.accountHolder,
            account_number: v.payout.accountNumber,
            ifsc: v.payout.ifsc.toUpperCase(),
          },
        }
      : { upi: { account_holder: v.payout.accountHolder, vpa: v.payout.vpa } }),
    kyc_details: {
      account_type: v.kyc.accountType,
      business_type: v.kyc.businessType,
      pan: v.kyc.pan.toUpperCase(),
      ...(v.kyc.gstin ? { gst: v.kyc.gstin.toUpperCase() } : {}),
    },
  };
}

export async function cashfreeCreateVendor(
  v: VendorInput,
  fetchImpl: FetchLike = fetch,
): Promise<VendorState> {
  const json = await cashfreeRequest<{ vendor_id?: string; status?: string; remarks?: string }>(
    'POST',
    '/easy-split/vendors',
    buildVendorPayload(v),
    fetchImpl,
  );
  return {
    vendorId: json.vendor_id ?? v.vendorId,
    status: json.status ?? 'UNKNOWN',
    remarks: json.remarks ?? null,
  };
}

export async function cashfreeFetchVendor(
  vendorId: string,
  fetchImpl: FetchLike = fetch,
): Promise<VendorState> {
  const json = await cashfreeRequest<{ vendor_id?: string; status?: string; remarks?: string }>(
    'GET',
    `/easy-split/vendors/${encodeURIComponent(vendorId)}`,
    undefined,
    fetchImpl,
  );
  return { vendorId, status: json.status ?? 'UNKNOWN', remarks: json.remarks ?? null };
}

export type CashfreeOrder = {
  payment_session_id: string;
  order_status: string;
  order_amount: number;
  order_currency: string;
};

export function cashfreeGetOrderEffect(
  orderId: string,
): Effect.Effect<CashfreeOrder, ProviderCallError, Cashfree> {
  return cashfreeRequestEffect<CashfreeOrder>('GET', `/orders/${encodeURIComponent(orderId)}`);
}

export function cashfreeGetOrder(orderId: string): Promise<CashfreeOrder> {
  return runCashfree(fetch, cashfreeGetOrderEffect(orderId));
}
