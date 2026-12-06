import { createHash, randomUUID } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { type Db, queryRows, schema } from '@udyamflow/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { Data, Effect } from 'effect';
import {
  CashfreeError,
  cashfreeGetRefundEffect,
  cashfreeRefundEffect,
  toCashfreeError,
} from '../cashfree';
import type { Cashfree } from '../effect/cashfree';
import {
  type ProviderCallError,
  ProviderConflict,
  ProviderRejected,
  ProviderUnavailable,
} from '../effect/errors';
import { appRuntime } from '../effect/runtime';
import { log } from '../lib/log';
import { stripeRefundTarget } from './lifecycle';
import { cashfreeOrderIdFor, getStripe } from './providers';

type Refund = typeof schema.paymentRefund.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;

export function refundState(status: string | null | undefined): Refund['status'] {
  if (status === 'succeeded' || status === 'SUCCESS') return 'succeeded';
  if (['failed', 'canceled', 'FAILED', 'CANCELLED', 'REJECTED'].includes(status ?? ''))
    return 'failed';
  return 'pending';
}

// Refunded total = the ledger (legacy baseline + completed refunds), floored
// by what the gateway reports for the charge minus refunds still in flight in
// our ledger. The gateway figure only adds refunds made outside the app
// (e.g. in the Stripe dashboard); it counts pending refunds and drops again
// when one fails, so it never marks a booking refunded on its own.
export async function syncRefundedTotal(db: Db, bookingId: string) {
  const total = sql`greatest(0, b.refund_baseline_cents + b.refund_completed_cents, b.refund_observed_cents - coalesce((SELECT sum(r.amount_cents) FROM payment_refund r WHERE r.booking_id = b.id AND r.kind = 'booking' AND r.status IN ('created', 'pending')), 0))`;
  await db.execute(sql`
    UPDATE booking b SET
      refunded_cents = ${total},
      payment_status = CASE
        WHEN ${total} > 0 AND ${total} >= coalesce(b.amount_cents, 0) THEN 'refunded'
        WHEN ${total} > 0 THEN 'partially_refunded'
        ELSE 'paid' END
    WHERE b.id = ${bookingId} AND b.payment_status IN ('paid', 'partially_refunded', 'refunded')
  `);
}

// One conditional statement claims the transition and applies its delta to
// the booking's counters, so repeated or out-of-order provider events can't
// count the same money twice. Allowed: created|pending → succeeded|failed,
// and succeeded → failed (Stripe can fail a refund after reporting success).
export async function finishRefund(
  db: Db,
  id: string,
  status: Refund['status'],
  providerRefundId?: string,
  error?: string,
) {
  if (status === 'pending') {
    await db
      .update(schema.paymentRefund)
      .set({ status, providerRefundId, updatedAt: new Date() })
      .where(
        and(
          eq(schema.paymentRefund.id, id),
          inArray(schema.paymentRefund.status, ['created', 'pending']),
        ),
      );
    return;
  }
  const [changed] = await queryRows<{ booking_id: string; kind: string }>(
    db,
    sql`
    WITH prev AS (
      SELECT id, booking_id, kind, amount_cents, reservation_cents, status FROM payment_refund
      WHERE id = ${id} FOR UPDATE
    ), finished AS (
      UPDATE payment_refund r SET
        status = ${status},
        provider_refund_id = coalesce(${providerRefundId ?? null}, r.provider_refund_id),
        updated_at = now(),
        error = CASE WHEN ${status} = 'failed' THEN coalesce(${error ?? null}, r.error, 'Refund failed at the gateway.') ELSE NULL END
      FROM prev p
      WHERE r.id = p.id AND (p.status IN ('created', 'pending') OR (p.status = 'succeeded' AND ${status} = 'failed'))
      RETURNING p.booking_id, p.kind, p.amount_cents, p.reservation_cents, p.status AS prev_status
    )
    UPDATE booking b SET
      refund_reserved_cents = greatest(0, b.refund_reserved_cents - CASE WHEN f.prev_status IN ('created', 'pending') THEN f.reservation_cents ELSE 0 END),
      refund_completed_cents = greatest(0, b.refund_completed_cents + CASE
        WHEN f.kind <> 'booking' THEN 0
        WHEN ${status} = 'succeeded' THEN f.amount_cents
        WHEN f.prev_status = 'succeeded' THEN -f.amount_cents
        ELSE 0 END)
    FROM finished f WHERE b.id = f.booking_id
    RETURNING b.id AS booking_id, f.kind
  `,
  );
  if (changed?.kind === 'booking') await syncRefundedTotal(db, changed.booking_id);
}

export async function recordProviderRefund(
  db: Db,
  args: {
    bookingId: string;
    provider: 'stripe' | 'cashfree';
    providerRefundId: string;
    amountCents: number;
    status: string;
    localId?: string;
    paymentId?: string;
  },
) {
  const [known] = await db
    .select()
    .from(schema.paymentRefund)
    .where(
      args.localId
        ? eq(schema.paymentRefund.id, args.localId)
        : and(
            eq(schema.paymentRefund.provider, args.provider),
            eq(schema.paymentRefund.providerRefundId, args.providerRefundId),
          ),
    );
  if (known) {
    if (
      known.bookingId !== args.bookingId ||
      known.provider !== args.provider ||
      known.amountCents !== args.amountCents
    )
      return;
    await finishRefund(db, known.id, refundState(args.status), args.providerRefundId);
    return;
  }
  // Refunds issued in the merchant's dashboard also enter the ledger.
  const [booking] = await db
    .select()
    .from(schema.booking)
    .where(eq(schema.booking.id, args.bookingId));
  if (!booking || !args.paymentId || booking.paymentId !== args.paymentId) return;
  const id = `rfd_${createHash('sha256').update(`${args.provider}:${args.providerRefundId}`).digest('hex').slice(0, 32)}`;
  await db
    .insert(schema.paymentRefund)
    .values({
      id,
      bookingId: booking.id,
      provider: args.provider,
      paymentId: args.paymentId,
      providerRefundId: args.providerRefundId,
      amountCents: args.amountCents,
    })
    .onConflictDoNothing();
  await finishRefund(db, id, refundState(args.status), args.providerRefundId);
}

// Errors after which the gateway definitely did not create the object
// (validation, card or balance rejections). Network errors, timeouts, 5xx,
// rate limits and idempotency conflicts are ambiguous: the request may have
// gone through, so the caller must keep its key and retry safely.
//
// In Effect code this is the `ProviderRejected` tag (see classifyStripeError
// and the Cashfree transport); this predicate stays for thrown errors.
export function isDefinitiveRejection(err: unknown): boolean {
  if (err instanceof ProviderRejected) return true;
  if (err instanceof CashfreeError)
    return err.status >= 400 && err.status < 500 && err.status !== 409 && err.status !== 429;
  const e = err as { type?: unknown; statusCode?: unknown } | null;
  if (e?.type !== 'StripeInvalidRequestError' && e?.type !== 'StripeCardError') return false;
  return e.statusCode !== 409 && e.statusCode !== 429;
}

// A thrown Stripe SDK error → typed provider error. Rejected exactly when
// `isDefinitiveRejection` says so; the original error is kept as `cause`.
export function classifyStripeError(err: unknown): ProviderCallError {
  const e = err as { statusCode?: unknown; code?: unknown } | null;
  const status = typeof e?.statusCode === 'number' ? e.statusCode : undefined;
  const message = err instanceof Error ? err.message : 'Stripe request failed';
  const code = typeof e?.code === 'string' ? e.code : null;
  if (isDefinitiveRejection(err))
    return new ProviderRejected({
      provider: 'stripe',
      status: status ?? 400,
      message,
      code,
      cause: err,
    });
  if (status === 409)
    return new ProviderConflict({ provider: 'stripe', status, message, code, cause: err });
  return new ProviderUnavailable({ provider: 'stripe', status, message, code, cause: err });
}

export const stripeCall = <A>(fn: () => Promise<A>) =>
  Effect.tryPromise({ try: fn, catch: classifyStripeError });

// The thing the pre-Effect code would have thrown: the Stripe SDK error, or
// a CashfreeError for Cashfree.
export function originalError(err: ProviderCallError): unknown {
  if (err.provider === 'stripe' && err.cause !== undefined) return err.cause;
  if (err.provider === 'cashfree') return toCashfreeError(err);
  return err;
}

// The gateway definitively refused to create the refund (only the create
// call can produce this).
class RefundRejected extends Data.TaggedError('RefundRejected')<{
  readonly original: unknown;
}> {}

// Anything else that went wrong while sending: the refund may exist at the
// gateway, so the row keeps its reservation and id for a safe retry.
class RefundUnconfirmed extends Data.TaggedError('RefundUnconfirmed')<{
  readonly original: unknown;
}> {}

const unconfirmed = (original: unknown) => new RefundUnconfirmed({ original });
// DB work inside the send: a failure there is just as ambiguous.
const step = <A>(fn: () => Promise<A>) => Effect.tryPromise({ try: fn, catch: unconfirmed });

function stripeRefundEffect(db: Db, refund: Refund) {
  return Effect.gen(function* () {
    const stripe = getStripe();
    if (!stripe)
      return yield* unconfirmed(
        new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Stripe is not configured.' }),
      );
    const opts = refund.accountId ? { stripeAccount: refund.accountId } : undefined;
    const lookup = <A>(fn: () => Promise<A>) =>
      stripeCall(fn).pipe(Effect.mapError((e) => unconfirmed(originalError(e))));
    let response: { id: string; status: string | null } | undefined = refund.providerRefundId
      ? yield* lookup(() => stripe.refunds.retrieve(refund.providerRefundId!, {}, opts))
      : undefined;
    if (!response) {
      const target = yield* step(() => stripeRefundTarget(stripe, refund.paymentId, opts));
      const earlier = yield* lookup(() => stripe.refunds.list({ ...target, limit: 100 }, opts));
      response = earlier.data.find((r) => r.metadata?.refundId === refund.id);
      response ??= yield* stripeCall(() =>
        stripe.refunds.create(
          {
            ...target,
            amount: refund.amountCents,
            metadata: { bookingId: refund.bookingId, refundId: refund.id },
            ...(refund.kind === 'duplicate' ? { reason: 'duplicate' as const } : {}),
          },
          { ...opts, idempotencyKey: refund.id },
        ),
      ).pipe(
        Effect.mapError((e) =>
          e._tag === 'ProviderRejected'
            ? new RefundRejected({ original: originalError(e) })
            : unconfirmed(originalError(e)),
        ),
      );
    }
    const done = response;
    yield* step(() => finishRefund(db, refund.id, refundState(done.status), done.id));
  });
}

function cashfreeRefundEffectFor(db: Db, refund: Refund) {
  return Effect.gen(function* () {
    // A row that was sent before (or came from the gateway) is looked up
    // first; only a refund Cashfree has never seen is posted.
    const sentBefore = !!refund.providerRefundId || !!refund.error || refund.status === 'pending';
    const getRefund = (id: string) =>
      cashfreeGetRefundEffect(refund.paymentId, id).pipe(
        Effect.mapError((e) => unconfirmed(originalError(e))),
      );
    let response = sentBefore ? yield* getRefund(refund.providerRefundId ?? refund.id) : null;
    if (!response && refund.providerRefundId && refund.providerRefundId !== refund.id)
      return yield* unconfirmed(new Error('Cashfree has no record of this refund yet.'));
    if (!response) {
      response = yield* cashfreeRefundEffect({
        orderId: refund.paymentId,
        amountPaise: refund.amountCents,
        vendorId: refund.vendorId,
        refundId: refund.id,
      }).pipe(
        // 409: this refund id already exists — read its state instead.
        Effect.catchTag('ProviderConflict', (conflict) =>
          getRefund(refund.id).pipe(
            Effect.flatMap((found) =>
              found ? Effect.succeed(found) : Effect.fail(unconfirmed(originalError(conflict))),
            ),
          ),
        ),
        Effect.mapError((e) =>
          e._tag === 'RefundUnconfirmed'
            ? e
            : e._tag === 'ProviderRejected'
              ? new RefundRejected({ original: originalError(e) })
              : unconfirmed(originalError(e)),
        ),
      );
    }
    const done = response;
    yield* step(() => finishRefund(db, refund.id, refundState(done.status), done.id));
  });
}

// Sends (or re-checks) one ledger row with its gateway. Safe to call again:
// a row the gateway may already know about is looked up before anything new
// is created, because Stripe forgets idempotency keys after ~24h.
//
// The typed failure decides what happens to the row: RefundRejected (the
// create call was refused) fails it and releases the reservation;
// RefundUnconfirmed (timeouts, 5xx, lookups, DB errors) keeps both.
export function submitRefundEffect(
  db: Db,
  refund: Refund,
): Effect.Effect<Refund, TRPCError, Cashfree> {
  if (refund.status === 'succeeded' || refund.status === 'failed') return Effect.succeed(refund);
  const send =
    refund.provider === 'stripe'
      ? stripeRefundEffect(db, refund)
      : cashfreeRefundEffectFor(db, refund);
  return send.pipe(
    Effect.catchTags({
      RefundRejected: (err) =>
        Effect.gen(function* () {
          const message =
            err.original instanceof Error
              ? err.original.message.slice(0, 500)
              : 'Gateway rejected the refund.';
          // Nothing was created: fail the row and release its reservation.
          yield* Effect.promise(() => finishRefund(db, refund.id, 'failed', undefined, message));
          return yield* Effect.fail(
            new TRPCError({
              code: 'BAD_REQUEST',
              message: `The payment gateway rejected this refund: ${message}`.slice(0, 300),
              cause: err.original,
            }),
          );
        }),
      RefundUnconfirmed: (err) =>
        Effect.gen(function* () {
          const message =
            err.original instanceof Error ? err.original.message.slice(0, 500) : 'Gateway error';
          log.warn('refund.unconfirmed', {
            refundId: refund.id,
            bookingId: refund.bookingId,
            err: err.original,
          });
          // A timeout may have happened after the provider accepted the
          // refund. Keep the reservation and the identifier for safe retries.
          yield* Effect.promise(() =>
            db
              .update(schema.paymentRefund)
              .set({ error: message, updatedAt: new Date() })
              .where(
                and(
                  eq(schema.paymentRefund.id, refund.id),
                  inArray(schema.paymentRefund.status, ['created', 'pending']),
                ),
              ),
          );
          return yield* Effect.fail(
            new TRPCError({
              code: 'BAD_GATEWAY',
              message: 'Refund not yet confirmed. Retry this refund to check it safely.',
              cause: err.original,
            }),
          );
        }),
    }),
    Effect.andThen(
      Effect.promise(
        async () =>
          (
            await db
              .select()
              .from(schema.paymentRefund)
              .where(eq(schema.paymentRefund.id, refund.id))
          )[0]!,
      ),
    ),
  );
}

export function submitRefund(db: Db, refund: Refund): Promise<Refund> {
  return appRuntime().runPromise(submitRefundEffect(db, refund));
}

export async function requestBookingRefund(db: Db, supplied: Booking, amountCents?: number) {
  const [booking] = await db
    .select()
    .from(schema.booking)
    .where(eq(schema.booking.id, supplied.id));
  if (!booking || !['paid', 'partially_refunded'].includes(booking.paymentStatus)) {
    throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Booking is not paid.' });
  }
  if (
    !booking.paymentId ||
    (booking.paymentProvider !== 'stripe' && booking.paymentProvider !== 'cashfree')
  ) {
    throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'No payment record.' });
  }
  let charged = booking.amountCents;
  if (charged == null && booking.serviceId)
    charged =
      (await db.select().from(schema.service).where(eq(schema.service.id, booking.serviceId)))[0]
        ?.priceCents ?? null;
  if (charged == null)
    throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Unknown payment amount.' });
  const [pending] = await db
    .select()
    .from(schema.paymentRefund)
    .where(
      and(
        eq(schema.paymentRefund.bookingId, booking.id),
        eq(schema.paymentRefund.kind, 'booking'),
        inArray(schema.paymentRefund.status, ['created', 'pending']),
      ),
    );
  // A full refund covers whatever is neither refunded nor already in flight.
  const remaining = charged - booking.refundedCents - booking.refundReservedCents;
  // Same request again (double click, webhook redelivery): reuse the row in
  // flight instead of reserving more.
  if (
    pending &&
    (amountCents === undefined ? remaining <= 0 : amountCents === pending.amountCents)
  ) {
    return pending.status === 'created' ? submitRefund(db, pending) : pending;
  }
  const amount = amountCents ?? remaining;
  if (amount <= 0 || !Number.isSafeInteger(amount))
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message:
        amountCents === undefined ? 'Nothing left to refund.' : 'Enter a positive refund amount.',
    });
  const id = `rfd_${randomUUID().replace(/-/g, '')}`;
  let accountId = booking.paymentAccountId;
  if (booking.paymentProvider === 'stripe' && booking.paymentId.startsWith('in_') && !accountId) {
    accountId =
      (
        await db
          .select()
          .from(schema.tenantSettings)
          .where(eq(schema.tenantSettings.organizationId, booking.organizationId))
      )[0]?.stripeAccountId ?? null;
  }
  const inserted = await queryRows<{ id: string }>(
    db,
    sql`
    WITH reserved AS (
      UPDATE booking SET refund_reserved_cents = refund_reserved_cents + ${amount}, amount_cents = coalesce(amount_cents, ${charged})
      WHERE id = ${booking.id} AND payment_status IN ('paid', 'partially_refunded')
        AND ${amount} <= coalesce(amount_cents, ${charged}) - refunded_cents - refund_reserved_cents
      RETURNING id
    )
    INSERT INTO payment_refund (id, booking_id, provider, payment_id, account_id, vendor_id, amount_cents, reservation_cents)
    SELECT ${id}, id, ${booking.paymentProvider}, ${booking.paymentProvider === 'cashfree' ? cashfreeOrderIdFor(booking) : booking.paymentId}, ${accountId}, ${booking.paymentVendorId}, ${amount}, ${amount} FROM reserved
    RETURNING id
  `,
  );
  if (!inserted.length && amountCents === undefined) {
    // A concurrent full refund reserved the balance first: report that one.
    const [raced] = await db
      .select()
      .from(schema.paymentRefund)
      .where(
        and(
          eq(schema.paymentRefund.bookingId, booking.id),
          eq(schema.paymentRefund.kind, 'booking'),
          inArray(schema.paymentRefund.status, ['created', 'pending']),
        ),
      );
    if (raced) return raced;
  }
  if (!inserted.length)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Refund exceeds the remaining balance or another refund is pending.',
    });
  const refund = (
    await db.select().from(schema.paymentRefund).where(eq(schema.paymentRefund.id, id))
  )[0]!;
  return submitRefund(db, refund);
}

export async function refundDuplicatePayment(
  db: Db,
  args: {
    bookingId: string;
    provider: 'stripe' | 'cashfree';
    paymentId: string;
    amountCents: number;
    accountId?: string | null;
    vendorId?: string | null;
  },
) {
  const id = `rfd_${createHash('sha256').update(`duplicate:${args.provider}:${args.paymentId}`).digest('hex').slice(0, 32)}`;
  await db
    .insert(schema.paymentRefund)
    .values({ id, ...args, kind: 'duplicate' })
    .onConflictDoNothing();
  const refund = (
    await db.select().from(schema.paymentRefund).where(eq(schema.paymentRefund.id, id))
  )[0]!;
  return submitRefund(db, refund);
}
