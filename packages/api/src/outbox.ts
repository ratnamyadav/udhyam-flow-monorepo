import { randomUUID } from 'node:crypto';
import { type Db, schema } from '@udyamflow/db';
import type { OutboxKind, OutboxResult } from '@udyamflow/db/schema';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { Cause, Effect, Exit } from 'effect';
import type { AppServices } from './effect/runtime';
import { appRuntime } from './effect/runtime';
import { log } from './lib/log';
import { type Channel, type ChannelOutcome, notifyConfirmedEffect } from './notify';
import { notifyStaffEffect } from './push';

// Notification outbox: notifications that must survive a crash (booking
// confirmations and the staff "new booking" push).
//
// 1. `enqueueBookingConfirmed` writes the rows *before* the state change
//    that confirms the booking (and again on every webhook redelivery). A
//    unique (kind, booking_id) index makes it idempotent, so a crash at any
//    point leaves either nothing done (the gateway redelivers) or a row the
//    sweep will deliver.
// 2. `deliverOutbox` claims due rows with a lease (UPDATE … RETURNING over a
//    FOR UPDATE SKIP LOCKED subquery, re-checking the due condition), so
//    concurrent runs never send the same row twice. A row whose booking
//    isn't confirmed yet is put back without using an attempt; one whose
//    booking was cancelled is skipped.
// 3. Channels already delivered are remembered in `result` and not resent.
//    Retryable failures (timeouts, 5xx, 429, 409) back off exponentially;
//    after MAX_ATTEMPTS, or when a provider definitively rejects a message,
//    the row is marked `failed`.
//
// Delivery runs right after the response (Next's `after()`, via
// `ctx.defer` in tRPC procedures) and is swept by the hourly cron.

export const MAX_ATTEMPTS = 6;
/** How long a claim holds a row before another run may take it over. */
export const CLAIM_LEASE_MS = 2 * 60_000;
/** Delay before re-checking a booking that is still waiting for payment. */
const NOT_READY_DELAY_MS = 60_000;

/** 1 min, 4 min, 16 min, 64 min, then capped at 4 h. */
export function backoffMs(attempts: number): number {
  return Math.min(60_000 * 4 ** Math.max(0, attempts - 1), 4 * 60 * 60_000);
}

type OutboxRow = typeof schema.notificationOutbox.$inferSelect;

export const CONFIRMATION_KINDS: readonly OutboxKind[] = ['booking_confirmed', 'staff_new_booking'];

/**
 * The (unawaited) insert for a booking's outbox rows — pass it to
 * `atomic()` next to the booking write so both commit together.
 */
export function outboxInsert(
  db: Db,
  booking: { id: string; organizationId: string },
  kinds: readonly OutboxKind[] = CONFIRMATION_KINDS,
) {
  return db
    .insert(schema.notificationOutbox)
    .values(
      kinds.map((kind) => ({
        id: `ntf_${randomUUID()}`,
        organizationId: booking.organizationId,
        bookingId: booking.id,
        kind,
        payload: {},
      })),
    )
    .onConflictDoNothing();
}

/** Customer confirmation + staff "new booking" push for one booking. */
export async function enqueueBookingConfirmed(
  db: Db,
  booking: { id: string; organizationId: string },
  kinds: readonly OutboxKind[] = CONFIRMATION_KINDS,
): Promise<void> {
  if (kinds.length) await outboxInsert(db, booking, kinds);
}

export type DeliverySummary = {
  claimed: number;
  sent: number;
  retrying: number;
  failed: number;
  skipped: number;
  deferred: number;
};

export type DeliverOptions = {
  ids?: string[];
  bookingIds?: string[];
  /** Rows claimed per batch (default 25). */
  limit?: number;
  /** Stop claiming new batches after this instant (cron deadline). */
  deadline?: Date;
  /** Claim batches until nothing is due (cron sweep); default: one batch. */
  drain?: boolean;
  now?: () => Date;
};

async function claim(db: Db, opts: DeliverOptions, now: Date): Promise<OutboxRow[]> {
  const t = schema.notificationOutbox;
  const due = and(
    eq(t.status, 'pending'),
    lte(t.nextAttemptAt, now),
    opts.ids?.length ? inArray(t.id, opts.ids) : undefined,
    opts.bookingIds?.length ? inArray(t.bookingId, opts.bookingIds) : undefined,
  );
  const candidates = db
    .select({ id: t.id })
    .from(t)
    .where(due)
    .orderBy(asc(t.nextAttemptAt))
    .limit(opts.limit ?? 25)
    .for('update', { skipLocked: true });
  return db
    .update(t)
    .set({
      claimedAt: now,
      nextAttemptAt: new Date(now.getTime() + CLAIM_LEASE_MS),
      attempts: sql`${t.attempts} + 1`,
    })
    .where(and(inArray(t.id, candidates), due))
    .returning();
}

type Outcome =
  | { kind: 'sent'; result: OutboxResult }
  | { kind: 'retry'; result: OutboxResult; error: string }
  | { kind: 'failed'; result: OutboxResult; error: string }
  | { kind: 'skipped'; reason: string }
  | { kind: 'deferred' };

function describe(outcome: ChannelOutcome): string {
  return 'error' in outcome
    ? `${outcome.status}: ${outcome.error.message}`.slice(0, 300)
    : outcome.status;
}

const DELIVERED = new Set(['sent', 'logged', 'disabled', 'none']);

// Folds this attempt's channel outcomes into the stored result.
function settle(row: OutboxRow, channels: Record<string, ChannelOutcome>): Outcome {
  const result: OutboxResult = { ...(row.result ?? {}) };
  for (const [channel, outcome] of Object.entries(channels)) result[channel] = describe(outcome);
  const failures = Object.entries(channels).filter(([, o]) => 'error' in o);
  if (!failures.length) return { kind: 'sent', result };
  const error = failures.map(([c, o]) => `${c}: ${describe(o)}`).join('; ');
  const retryable = failures.some(([, o]) => o.status === 'unavailable' || o.status === 'conflict');
  if (retryable && row.attempts < MAX_ATTEMPTS) return { kind: 'retry', result, error };
  return { kind: 'failed', result, error };
}

function deliverRow(db: Db, row: OutboxRow): Effect.Effect<Outcome, never, AppServices> {
  return Effect.gen(function* () {
    if (!row.bookingId) return { kind: 'skipped', reason: 'no booking' } as const;
    const bookingId = row.bookingId;
    const [booking] = yield* Effect.promise(() =>
      db
        .select({ status: schema.booking.status })
        .from(schema.booking)
        .where(eq(schema.booking.id, bookingId)),
    );
    if (!booking) return { kind: 'skipped', reason: 'booking deleted' } as const;
    // Enqueued ahead of the confirming update: wait for it (or for the hold
    // to lapse, after which the booking is `expired` and skipped).
    if (booking.status === 'pending_payment') return { kind: 'deferred' } as const;
    if (booking.status !== 'confirmed')
      return { kind: 'skipped', reason: `booking is ${booking.status}` } as const;

    if (row.kind === 'booking_confirmed') {
      const skip = new Set(
        Object.entries(row.result ?? {})
          .filter(([, v]) => DELIVERED.has(v))
          .map(([c]) => c as Channel),
      );
      const notice = yield* notifyConfirmedEffect(db, bookingId, {
        skip,
        idempotencyKey: row.id,
      });
      if (!notice.found) return { kind: 'skipped', reason: 'booking deleted' } as const;
      return settle(row, notice.channels as Record<string, ChannelOutcome>);
    }
    // staff_new_booking
    const pushed = yield* Effect.result(notifyStaffEffect(db, bookingId, 'booked'));
    return settle(row, {
      push:
        pushed._tag === 'Success'
          ? { status: pushed.success === 'none' ? 'logged' : 'sent' }
          : {
              status:
                pushed.failure._tag === 'ProviderRejected'
                  ? 'rejected'
                  : pushed.failure._tag === 'ProviderConflict'
                    ? 'conflict'
                    : 'unavailable',
              error: pushed.failure,
            },
    });
  });
}

async function record(db: Db, row: OutboxRow, outcome: Outcome, now: Date) {
  const t = schema.notificationOutbox;
  const mine = and(eq(t.id, row.id), eq(t.status, 'pending'));
  switch (outcome.kind) {
    case 'sent':
      await db
        .update(t)
        .set({ status: 'sent', sentAt: now, result: outcome.result, lastError: null })
        .where(mine);
      return;
    case 'retry':
      await db
        .update(t)
        .set({
          result: outcome.result,
          lastError: outcome.error,
          nextAttemptAt: new Date(now.getTime() + backoffMs(row.attempts)),
        })
        .where(mine);
      return;
    case 'failed':
      await db
        .update(t)
        .set({ status: 'failed', result: outcome.result, lastError: outcome.error })
        .where(mine);
      log.error('outbox.failed', {
        outboxId: row.id,
        kind: row.kind,
        bookingId: row.bookingId,
        attempts: row.attempts,
        error: outcome.error,
      });
      return;
    case 'skipped':
      await db.update(t).set({ status: 'skipped', lastError: outcome.reason }).where(mine);
      return;
    case 'deferred':
      // Not an attempt: give it back.
      await db
        .update(t)
        .set({
          attempts: sql`greatest(0, ${t.attempts} - 1)`,
          nextAttemptAt: new Date(now.getTime() + NOT_READY_DELAY_MS),
        })
        .where(mine);
      return;
  }
}

export function deliverOutboxEffect(
  db: Db,
  opts: DeliverOptions = {},
): Effect.Effect<DeliverySummary, never, AppServices> {
  return Effect.gen(function* () {
    const clock = opts.now ?? (() => new Date());
    const summary: DeliverySummary = {
      claimed: 0,
      sent: 0,
      retrying: 0,
      failed: 0,
      skipped: 0,
      deferred: 0,
    };
    while (true) {
      if (opts.deadline && clock() >= opts.deadline) break;
      const rows = yield* Effect.promise(() => claim(db, opts, clock()));
      summary.claimed += rows.length;
      yield* Effect.forEach(
        rows,
        (row) =>
          deliverRow(db, row).pipe(
            Effect.exit,
            Effect.flatMap((exit) =>
              Effect.promise(async () => {
                const outcome: Outcome = Exit.isSuccess(exit)
                  ? exit.value
                  : {
                      kind: row.attempts < MAX_ATTEMPTS ? 'retry' : 'failed',
                      result: row.result ?? {},
                      error: Cause.pretty(exit.cause).slice(0, 500),
                    };
                await record(db, row, outcome, clock());
                if (outcome.kind === 'sent') summary.sent++;
                else if (outcome.kind === 'retry') summary.retrying++;
                else if (outcome.kind === 'failed') summary.failed++;
                else if (outcome.kind === 'skipped') summary.skipped++;
                else summary.deferred++;
              }),
            ),
          ),
        { concurrency: 5, discard: true },
      );
      if (!opts.drain || rows.length < (opts.limit ?? 25)) break;
    }
    return summary;
  });
}

/** Delivers due outbox rows. Never throws; failures are recorded on the rows. */
export async function deliverOutbox(db: Db, opts: DeliverOptions = {}): Promise<DeliverySummary> {
  try {
    return await appRuntime().runPromise(deliverOutboxEffect(db, opts));
  } catch (err) {
    log.error('outbox.deliver_failed', { err });
    return { claimed: 0, sent: 0, retrying: 0, failed: 0, skipped: 0, deferred: 0 };
  }
}
