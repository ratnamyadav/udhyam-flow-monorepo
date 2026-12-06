import { TRPCError } from '@trpc/server';
import { type Db, schema } from '@udyamflow/db';
import {
  HttpLive,
  makeHttp,
  NotifierTest,
  ProviderConflict,
  ProviderNotConfigured,
  ProviderRejected,
  ProviderUnavailable,
  type SentMessage,
} from '@udyamflow/notifications/effect';
import { eq, sql } from 'drizzle-orm';
import { Effect, Exit, Layer } from 'effect';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { rethrowable, runBackground, runProcedure, toTRPCError } from '../src/effect/boundary';
import { CashfreeLive } from '../src/effect/cashfree';
import { Conflict, errorForStatus, NotFound } from '../src/effect/errors';
import { isFreshWebhookTimestamp } from '../src/memberships/webhook';
import {
  backoffMs,
  deliverOutboxEffect,
  enqueueBookingConfirmed,
  MAX_ATTEMPTS,
} from '../src/outbox';
import { capturePayment, expireStaleHolds, markBookingPaid } from '../src/payments/lifecycle';
import { appRouter } from '../src/router';
import type { Context } from '../src/trpc';
import { handleInboundWhatsApp } from '../src/whatsapp/handle-inbound';
import { normalizePhoneForMatch } from '../src/whatsapp/inbound';
import { runReminders } from '../src/whatsapp/run-reminders';
import {
  addService,
  createTestDb,
  type Fixture,
  seedOrg,
  slotOn,
  uid,
  userCaller,
} from './helpers/harness';

// ─── Http service ────────────────────────────────────────────────────────

function scriptedFetch(responses: Array<Response | Error>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)]!;
    if (next instanceof Error) throw next;
    return next.clone();
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromiseExit(effect);

describe('Http service', () => {
  it('retries an idempotent GET on 5xx and returns the final response', async () => {
    const { fetch, calls } = scriptedFetch([
      new Response('down', { status: 503 }),
      new Response('{"ok":true}', { status: 200 }),
    ]);
    const http = makeHttp({ fetch, retryBaseMs: 1 });
    const exit = await run(http.request({ provider: 't', method: 'GET', url: 'https://x.test/a' }));
    expect(calls).toHaveLength(2);
    expect(Exit.isSuccess(exit) && exit.value.json).toEqual({ ok: true });
  });

  it('gives up after the retry budget and hands back the last 5xx response', async () => {
    const { fetch, calls } = scriptedFetch([new Response('down', { status: 502 })]);
    const http = makeHttp({ fetch, retryBaseMs: 1 });
    const exit = await run(
      http.request({ provider: 't', method: 'GET', url: 'https://x.test/a', retries: 2 }),
    );
    expect(calls).toHaveLength(3);
    expect(Exit.isSuccess(exit) && exit.value.status).toBe(502);
  });

  it('never retries a POST without an idempotency key', async () => {
    const { fetch, calls } = scriptedFetch([new Response('down', { status: 500 })]);
    const http = makeHttp({ fetch, retryBaseMs: 1 });
    await run(http.request({ provider: 't', method: 'POST', url: 'https://x.test/a', body: '{}' }));
    expect(calls).toHaveLength(1);
  });

  it('retries a keyed POST, and not a 4xx', async () => {
    const keyed = scriptedFetch([new Error('socket hang up'), new Response('{}', { status: 201 })]);
    const http = makeHttp({ fetch: keyed.fetch, retryBaseMs: 1 });
    const ok = await run(
      http.request({
        provider: 't',
        method: 'POST',
        url: 'https://x.test/a',
        idempotencyKey: 'k1',
      }),
    );
    expect(keyed.calls).toHaveLength(2);
    expect(Exit.isSuccess(ok) && ok.value.status).toBe(201);

    const rejected = scriptedFetch([new Response('bad', { status: 400 })]);
    const http2 = makeHttp({ fetch: rejected.fetch, retryBaseMs: 1 });
    const res = await run(http2.request({ provider: 't', method: 'GET', url: 'https://x.test/a' }));
    expect(rejected.calls).toHaveLength(1);
    expect(Exit.isSuccess(res) && res.value.status).toBe(400);
  });

  it('times out a hung call, aborts the fetch, and fails ProviderUnavailable', async () => {
    let aborted = false;
    const hung = ((_url: string, init?: RequestInit) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
      })) as unknown as typeof fetch;
    const http = makeHttp({ fetch: hung, retryBaseMs: 1 });
    const exit = await run(
      http.request({ provider: 'slow', method: 'POST', url: 'https://x.test/a', timeoutMs: 20 }),
    );
    expect(aborted).toBe(true);
    expect(Exit.isFailure(exit)).toBe(true);
    const err = Exit.isFailure(exit) ? rethrowable(exit.cause) : null;
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe('BAD_GATEWAY');
    expect(((err as TRPCError).cause as ProviderUnavailable).message).toMatch(
      /timed out after 20ms/,
    );
  });

  it('maps HTTP statuses to typed provider errors', () => {
    const at = (status: number) => errorForStatus({ provider: 'p', status, message: 'm' })._tag;
    expect(at(400)).toBe('ProviderRejected');
    expect(at(404)).toBe('ProviderRejected');
    expect(at(409)).toBe('ProviderConflict');
    expect(at(429)).toBe('ProviderUnavailable');
    expect(at(503)).toBe('ProviderUnavailable');
  });
});

// ─── Boundary ────────────────────────────────────────────────────────────

describe('Effect boundary', () => {
  it('maps every typed error to a tRPC code', () => {
    const code = (e: Parameters<typeof toTRPCError>[0]) => toTRPCError(e).code;
    expect(code(new ProviderRejected({ provider: 'p', status: 400, message: 'bad' }))).toBe(
      'BAD_REQUEST',
    );
    expect(code(new ProviderRejected({ provider: 'p', status: 401, message: 'auth' }))).toBe(
      'PRECONDITION_FAILED',
    );
    expect(code(new ProviderConflict({ provider: 'p', status: 409, message: 'dup' }))).toBe(
      'CONFLICT',
    );
    expect(code(new ProviderUnavailable({ provider: 'p', message: 'down' }))).toBe('BAD_GATEWAY');
    expect(code(new ProviderNotConfigured({ provider: 'p', message: 'no keys' }))).toBe(
      'PRECONDITION_FAILED',
    );
    expect(code(new NotFound({ entity: 'booking', message: 'gone' }))).toBe('NOT_FOUND');
    expect(code(new Conflict({ message: 'taken' }))).toBe('CONFLICT');
  });

  it('runProcedure rethrows mapped failures and defects unchanged', async () => {
    await expect(
      runProcedure(
        Effect.fail(new ProviderRejected({ provider: 'p', status: 422, message: 'no' })),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'no' });
    const original = new TRPCError({ code: 'FORBIDDEN', message: 'nope' });
    await expect(runProcedure(Effect.die(original))).rejects.toBe(original);
    expect(await runProcedure(Effect.succeed(42))).toBe(42);
  });

  it('runBackground returns the Exit instead of throwing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = await runBackground(Effect.fail(new Conflict({ message: 'x' })), 'test');
    expect(Exit.isFailure(exit)).toBe(true);
  });
});

// ─── Database-backed ─────────────────────────────────────────────────────

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function insertBooking(
  f: Fixture,
  values: Partial<typeof schema.booking.$inferInsert> & { hhmm?: string; daysAhead?: number },
) {
  const { hhmm = '10:00', daysAhead = 1, ...rest } = values;
  const { start } = slotOn(f, daysAhead, hhmm);
  const id = uid('bkg');
  await db.insert(schema.booking).values({
    id,
    organizationId: f.orgId,
    locationId: f.locationId,
    resourceId: f.resourceId,
    customerName: 'Asha Rao',
    customerEmail: 'asha@example.com',
    slotStart: start,
    slotEnd: new Date(start.getTime() + 30 * 60_000),
    status: 'confirmed',
    ...rest,
  });
  return id;
}

const outboxRows = (bookingId: string) =>
  db
    .select()
    .from(schema.notificationOutbox)
    .where(eq(schema.notificationOutbox.bookingId, bookingId));

type Fail = (m: SentMessage) => ProviderUnavailable | ProviderRejected | undefined;

// Delivers with recorded (fake) channels instead of real providers.
function deliver(sent: SentMessage[], fail?: Fail, bookingIds?: string[]) {
  const expo = (async () => Response.json({ data: [] })) as unknown as typeof fetch;
  const layer = Layer.mergeAll(NotifierTest(sent, fail), CashfreeLive).pipe(
    Layer.provideMerge(HttpLive({ fetch: expo })),
  );
  return Effect.runPromise(deliverOutboxEffect(db, { bookingIds }).pipe(Effect.provide(layer)));
}

describe('notification outbox', () => {
  it('enqueues idempotently and delivers a confirmation exactly once', async () => {
    const f = await seedOrg(db);
    const id = await insertBooking(f, {});
    await enqueueBookingConfirmed(db, { id, organizationId: f.orgId });
    await enqueueBookingConfirmed(db, { id, organizationId: f.orgId });
    expect(await outboxRows(id)).toHaveLength(2);

    const sent: SentMessage[] = [];
    const summary = await deliver(sent, undefined, [id]);
    expect(summary).toMatchObject({ claimed: 2, sent: 2 });
    expect(sent.filter((m) => m.channel === 'email')).toHaveLength(1);
    expect((await outboxRows(id)).every((r) => r.status === 'sent')).toBe(true);

    await deliver(sent, undefined, [id]);
    expect(sent.filter((m) => m.channel === 'email')).toHaveLength(1);
  });

  it('still delivers when the process died after the payment confirmed the booking', async () => {
    const f = await seedOrg(db, { currency: 'USD' });
    const id = await insertBooking(f, {
      status: 'pending_payment',
      paymentStatus: 'pending',
      paymentProvider: 'stripe',
      paymentId: 'cs_crash',
      amountCents: 2_500,
      currency: 'USD',
      holdExpiresAt: new Date(Date.now() + 10 * 60_000),
    });
    // First delivery confirms the booking, then "crashes" before delivering.
    expect(await markBookingPaid(db, { bookingId: id, paymentId: 'cs_crash' })).toBe('confirmed');
    expect((await outboxRows(id)).map((r) => r.status)).toEqual(['pending', 'pending']);

    // The gateway redelivers: nothing new is enqueued, and the caller's
    // delivery (or the cron sweep) sends what the first one left behind.
    const { outcome } = await capturePayment(db, {
      bookingId: id,
      paymentId: 'cs_crash',
      provider: 'stripe',
    });
    expect(outcome).toBe('already_settled');
    expect(await outboxRows(id)).toHaveLength(2);
    const sent: SentMessage[] = [];
    await deliver(sent, undefined, [id]);
    expect(sent.filter((m) => m.channel === 'email')).toHaveLength(1);
  });

  it('holds rows for a booking still waiting for payment and skips cancelled ones', async () => {
    const f = await seedOrg(db);
    const waiting = await insertBooking(f, { status: 'pending_payment', hhmm: '11:00' });
    const cancelled = await insertBooking(f, { status: 'cancelled', hhmm: '12:00' });
    await enqueueBookingConfirmed(db, { id: waiting, organizationId: f.orgId });
    await enqueueBookingConfirmed(db, { id: cancelled, organizationId: f.orgId });
    const sent: SentMessage[] = [];
    const summary = await deliver(sent, undefined, [waiting, cancelled]);
    expect(summary).toMatchObject({ deferred: 2, skipped: 2 });
    expect(sent).toHaveLength(0);
    const held = await outboxRows(waiting);
    expect(held.every((r) => r.status === 'pending' && r.attempts === 0)).toBe(true);
    expect(held[0]!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect((await outboxRows(cancelled)).every((r) => r.status === 'skipped')).toBe(true);
  });

  it('lets only one of two concurrent runs claim a row', async () => {
    const f = await seedOrg(db);
    const id = await insertBooking(f, {});
    await enqueueBookingConfirmed(db, { id, organizationId: f.orgId }, ['booking_confirmed']);
    const sent: SentMessage[] = [];
    const [a, b] = await Promise.all([
      deliver(sent, undefined, [id]),
      deliver(sent, undefined, [id]),
    ]);
    expect(a.claimed + b.claimed).toBe(1);
    expect(sent.filter((m) => m.channel === 'email')).toHaveLength(1);
  });

  it('retries only the failed channel with backoff, then gives up after the last attempt', async () => {
    const f = await seedOrg(db);
    await db
      .update(schema.tenantSettings)
      .set({ enableSms: true })
      .where(eq(schema.tenantSettings.organizationId, f.orgId));
    const id = await insertBooking(f, { customerPhone: '+919876543210' });
    await enqueueBookingConfirmed(db, { id, organizationId: f.orgId }, ['booking_confirmed']);

    const sent: SentMessage[] = [];
    const smsDown: Fail = (m) =>
      m.channel === 'sms'
        ? new ProviderUnavailable({ provider: 'msg91', message: 'down' })
        : undefined;
    const started = Date.now();
    await deliver(sent, smsDown, [id]);
    let [row] = await outboxRows(id);
    expect(row).toMatchObject({ status: 'pending', attempts: 1 });
    expect(row!.result).toMatchObject({ email: 'sent', sms: 'unavailable: down' });
    expect(row!.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(started + backoffMs(1) - 1000);

    // Due again: SMS goes out, the email isn't repeated.
    const due = () =>
      db
        .update(schema.notificationOutbox)
        .set({ nextAttemptAt: new Date(Date.now() - 1000) })
        .where(eq(schema.notificationOutbox.id, row!.id));
    await due();
    await deliver(sent, undefined, [id]);
    [row] = await outboxRows(id);
    expect(row!.status).toBe('sent');
    expect(sent.filter((m) => m.channel === 'email')).toHaveLength(1);
    expect(sent.filter((m) => m.channel === 'sms')).toHaveLength(1);

    // A row on its last attempt that still fails is marked failed.
    const id2 = await insertBooking(f, { hhmm: '13:00' });
    await enqueueBookingConfirmed(db, { id: id2, organizationId: f.orgId }, ['booking_confirmed']);
    await db
      .update(schema.notificationOutbox)
      .set({ attempts: MAX_ATTEMPTS - 1 })
      .where(eq(schema.notificationOutbox.bookingId, id2));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const emailDown: Fail = (m) =>
      m.channel === 'email'
        ? new ProviderUnavailable({ provider: 'resend', message: 'down' })
        : undefined;
    await deliver(sent, emailDown, [id2]);
    expect((await outboxRows(id2))[0]).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS });
  });

  it('fails a row at once when the provider rejects the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const f = await seedOrg(db);
    const id = await insertBooking(f, {});
    await enqueueBookingConfirmed(db, { id, organizationId: f.orgId }, ['booking_confirmed']);
    const rejected: Fail = () =>
      new ProviderRejected({ provider: 'resend', status: 422, message: 'invalid to' });
    await deliver([], rejected, [id]);
    const [row] = await outboxRows(id);
    expect(row).toMatchObject({ status: 'failed', attempts: 1 });
    expect(row!.lastError).toMatch(/invalid to/);
  });

  it('enqueues a free public booking with the booking write', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { resourceIds: [f.resourceId] });
    const caller = appRouter.createCaller({
      db,
      session: null,
      headers: new Headers({ 'x-real-ip': '10.77.0.1' }),
    } as Context);
    const { start } = slotOn(f, 2, '09:00');
    const booking = await caller.booking.create({
      orgSlug: f.slug,
      locationId: f.locationId,
      resourceId: f.resourceId,
      serviceId,
      customerName: 'Free Customer',
      customerEmail: 'free@example.com',
      slotStart: start.toISOString(),
    });
    // No `defer` in this context, so delivery ran inline before returning.
    const rows = await outboxRows(booking.id);
    expect(rows.map((r) => r.kind).sort()).toEqual(['booking_confirmed', 'staff_new_booking']);
    expect(rows.every((r) => r.status === 'sent')).toBe(true);
  });
});

// ─── Scoped hold expiry ──────────────────────────────────────────────────

describe('expireStaleHolds', () => {
  it('only touches lapsed holds inside the given scope', async () => {
    const a = await seedOrg(db);
    const b = await seedOrg(db);
    const lapsed = {
      status: 'pending_payment' as const,
      holdExpiresAt: new Date(Date.now() - 1000),
    };
    const inA = await insertBooking(a, { ...lapsed, hhmm: '14:00' });
    const inB = await insertBooking(b, { ...lapsed, hhmm: '14:00' });
    const status = async (id: string) =>
      (await db.select().from(schema.booking).where(eq(schema.booking.id, id)))[0]!.status;

    await expireStaleHolds(db, { organizationId: a.orgId });
    expect(await status(inA)).toBe('expired');
    expect(await status(inB)).toBe('pending_payment');

    await expireStaleHolds(db, { bookingId: inB });
    expect(await status(inB)).toBe('expired');
  });
});

// ─── WhatsApp phone matching in SQL ──────────────────────────────────────

describe('WhatsApp label replies', () => {
  it('normalises phones in SQL exactly like normalizePhoneForMatch', async () => {
    const inputs = [
      '+91 98765-43210',
      '919876543210',
      '09876543210',
      '0091 98765 43210',
      '9876543210',
      '+1 (415) 555-0123',
      '14155550123',
      '12345',
      '',
      'abc',
      '00441234567890',
    ];
    for (const input of inputs) {
      const rows = await db.execute<{ key: string | null }>(
        sql`SELECT normalize_phone_for_match(${input}) AS key`,
      );
      const [row] = (rows as unknown as { rows: { key: string | null }[] }).rows;
      expect(row?.key ?? null, input).toBe(normalizePhoneForMatch(input));
    }
  });

  it('resolves a label-only reply to the sender’s reminded booking via the phone index', async () => {
    const f = await seedOrg(db);
    const id = await insertBooking(f, {
      customerPhone: '+91 98765-11111',
      reminderSentAt: new Date(),
      hhmm: '15:00',
    });
    // Another tenant's customer with a different number must not match.
    const other = await seedOrg(db);
    await insertBooking(other, { customerPhone: '9876522222', reminderSentAt: new Date() });

    const replies: string[] = [];
    const result = await handleInboundWhatsApp(
      db,
      { customerNumber: '919876511111', contentType: 'button', text: 'Confirm' },
      {
        appUrl: 'https://app.test',
        sendText: async ({ text }) => {
          replies.push(text);
        },
      },
    );
    expect(result).toEqual({ outcome: 'confirmed', bookingId: id });
    expect(replies).toHaveLength(1);
  });
});

// ─── Reports ─────────────────────────────────────────────────────────────

describe('dashboard reports (SQL aggregation)', () => {
  it('keeps the output shapes', async () => {
    const f = await seedOrg(db);
    await insertBooking(f, {
      daysAhead: 0,
      hhmm: '09:00',
      paymentStatus: 'paid',
      paidAt: new Date(),
      amountCents: 1_000,
      currency: 'INR',
    });
    await insertBooking(f, {
      daysAhead: 0,
      hhmm: '10:00',
      paymentStatus: 'partially_refunded',
      paidAt: new Date(),
      amountCents: 2_000,
      refundedCents: 500,
      currency: 'INR',
    });
    await insertBooking(f, {
      daysAhead: 0,
      hhmm: '11:00',
      paymentStatus: 'paid',
      paidAt: new Date(),
      amountCents: 700,
      currency: 'USD',
    });
    const caller = userCaller(db, f.ownerId, f.orgId);
    const weekly = await caller.report.weekly();
    expect(weekly).toEqual({ thisWeek: expect.any(Number), lastWeek: expect.any(Number) });
    expect(weekly.thisWeek + weekly.lastWeek).toBeGreaterThanOrEqual(3);
    expect(await caller.report.revenueMtd()).toEqual([
      { currency: 'INR', cents: 2_500 },
      { currency: 'USD', cents: 700 },
    ]);
    const util = await caller.report.utilization7d();
    // One resource open 8h a day, 7 days a week.
    expect(util.available).toBe(7 * 8 * 60);
    expect(typeof util.booked).toBe('number');
  });
});

// ─── Reminders cron ──────────────────────────────────────────────────────

describe('runReminders', () => {
  it('sends with bounded concurrency and defers work past the deadline', async () => {
    const f = await seedOrg(db);
    await db
      .update(schema.tenantSettings)
      .set({ enableWhatsapp: true })
      .where(eq(schema.tenantSettings.organizationId, f.orgId));
    // Far from every other test's bookings, so only these three are due.
    const now = new Date('2031-03-04T06:00:00Z');
    const at = (minutes: number) => new Date(now.getTime() + (24 * 60 + minutes) * 60_000);
    for (const m of [0, 5, 10]) {
      await db.insert(schema.booking).values({
        id: uid('bkg'),
        organizationId: f.orgId,
        locationId: f.locationId,
        resourceId: f.resourceId,
        customerName: 'Reminder Customer',
        customerPhone: '+919800000000',
        slotStart: at(m),
        slotEnd: at(m + 5),
        status: 'confirmed',
      });
    }
    const whatsApp = vi.fn(async () => {});
    const senders = { whatsApp, sms: vi.fn(async () => {}) };

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const late = await runReminders(db, {
      appUrl: 'https://app.test',
      now,
      senders,
      deadline: new Date(now.getTime() - 1),
      clock: () => now.getTime(),
    });
    expect(late).toMatchObject({ scanned: 3, sent: 0, deferred: 3, saturated: true });

    const result = await runReminders(db, { appUrl: 'https://app.test', now, senders });
    expect(result).toMatchObject({ scanned: 3, sent: 3, failed: 0, deferred: 0, saturated: false });
    expect(whatsApp).toHaveBeenCalledTimes(3);
  });
});

// ─── tRPC context ────────────────────────────────────────────────────────

describe('per-request membership memo', () => {
  it('looks the membership up once for a batch of tenant procedures', async () => {
    const f = await seedOrg(db);
    let selects = 0;
    const counting = new Proxy(db, {
      get(target, prop) {
        const value = Reflect.get(target, prop);
        if (prop === 'select')
          return (...args: unknown[]) => {
            selects++;
            return (value as (...a: unknown[]) => unknown).apply(target, args);
          };
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const session = {
      user: { id: f.ownerId, name: 'U', email: 'u@example.com', role: 'user' },
      session: { id: uid('ses'), userId: f.ownerId, activeOrganizationId: f.orgId },
    } as unknown as Context['session'];
    const count = async (cache?: Map<string, Promise<unknown>>) => {
      selects = 0;
      const caller = appRouter.createCaller({
        db: counting,
        session,
        headers: new Headers(),
        cache,
      } as Context);
      await caller.report.weekly();
      await caller.report.weekly();
      return selects;
    };
    const without = await count();
    const withMemo = await count(new Map());
    expect(without - withMemo).toBe(1);
  });
});

// ─── Webhook freshness ───────────────────────────────────────────────────

describe('Cashfree webhook freshness', () => {
  it('accepts recent timestamps in seconds or ms and rejects stale or junk ones', () => {
    const now = 1_800_000_000_000;
    expect(isFreshWebhookTimestamp(String(now / 1000), now)).toBe(true);
    expect(isFreshWebhookTimestamp(String(now - 60_000), now)).toBe(true);
    expect(isFreshWebhookTimestamp(String(now / 1000 - 11 * 60), now)).toBe(false);
    expect(isFreshWebhookTimestamp('yesterday', now)).toBe(false);
    expect(isFreshWebhookTimestamp(null, now)).toBe(false);
  });
});
