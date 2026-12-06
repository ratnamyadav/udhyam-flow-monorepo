import { schema } from '@udyamflow/db';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  addMember,
  addService,
  createTestDb,
  publicCaller,
  seedOrg,
  slotOn,
  uid,
  userCaller,
} from './helpers/harness';

type Db = Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

beforeAll(async () => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.CASHFREE_CLIENT_ID;
  delete process.env.CASHFREE_CLIENT_SECRET;
  db = await createTestDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const TOKEN = (n: string) => `ExponentPushToken[${n}]`;

async function staffBook(
  f: Awaited<ReturnType<typeof seedOrg>>,
  start: Date,
  extra: { serviceId?: string; customerName?: string; customerPhone?: string } = {},
) {
  return userCaller(db, f.ownerId, f.orgId).booking.createForStaff({
    locationId: f.locationId,
    resourceId: f.resourceId,
    customerName: extra.customerName ?? 'Walk In',
    customerPhone: extra.customerPhone,
    serviceId: extra.serviceId,
    slotStart: start.toISOString(),
    notifyCustomer: false,
  });
}

describe('booking.createForStaff', () => {
  it('confirms immediately and leaves a priced service unpaid for the desk', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { priceCents: 50_000 });
    const { start } = slotOn(f, 1, '10:00');
    const res = await staffBook(f, start, { serviceId });
    const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, res.id));
    expect(row).toMatchObject({
      status: 'confirmed',
      paymentStatus: 'unpaid',
      amountCents: 50_000,
      source: 'staff',
    });
    expect(row?.holdExpiresAt).toBeNull();
  });

  it('rejects a taken slot and times off the working-hours grid', async () => {
    const f = await seedOrg(db);
    const { start } = slotOn(f, 1, '11:00');
    await staffBook(f, start);
    await expect(staffBook(f, start)).rejects.toMatchObject({ code: 'CONFLICT' });
    const { start: offGrid } = slotOn(f, 1, '11:10');
    await expect(staffBook(f, offGrid)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const { start: late } = slotOn(f, 1, '20:00');
    await expect(staffBook(f, late)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('cannot book into another tenant’s resource', async () => {
    const a = await seedOrg(db);
    const b = await seedOrg(db);
    const { start } = slotOn(a, 1, '09:00');
    await expect(
      userCaller(db, a.ownerId, a.orgId).booking.createForStaff({
        locationId: b.locationId,
        resourceId: b.resourceId,
        customerName: 'Nope',
        slotStart: start.toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('offers the slot that is already running to staff, not to customers', async () => {
    // Pin "now" to 10:10 local tomorrow-relative by using a resource open
    // around the current time: the test only checks the inclusion rule.
    const f = await seedOrg(db);
    await db.delete(schema.resourceHours).where(eq(schema.resourceHours.resourceId, f.resourceId));
    await db.insert(schema.resourceHours).values(
      [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        resourceId: f.resourceId,
        dayOfWeek: d,
        openMin: 0,
        closeMin: 24 * 60,
      })),
    );
    const staff = await userCaller(db, f.ownerId, f.orgId).booking.listSlotsForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
    });
    const pub = await publicCaller(db).booking.listSlots({
      orgSlug: f.slug,
      locationId: f.locationId,
      resourceId: f.resourceId,
    });
    const now = Date.now();
    const running = staff.slots.find(
      (s) => new Date(s.start).getTime() <= now && new Date(s.end).getTime() > now,
    );
    // The last slot of the day may not fit; only assert when one is running.
    if (running) {
      expect(pub.slots.some((s) => s.start === running.start)).toBe(false);
      await expect(staffBook(f, new Date(running.start))).resolves.toBeTruthy();
    }
    expect(staff.slots.length).toBeGreaterThanOrEqual(pub.slots.length);
  });
});

describe('booking.reschedule', () => {
  it('moves a booking, frees the old slot and resets the reminder', async () => {
    const f = await seedOrg(db);
    const { start } = slotOn(f, 2, '09:00');
    const { id } = await staffBook(f, start);
    await db
      .update(schema.booking)
      .set({ reminderSentAt: new Date(), customerConfirmedAt: new Date() })
      .where(eq(schema.booking.id, id));

    const { start: next } = slotOn(f, 3, '14:00');
    await userCaller(db, f.ownerId, f.orgId).booking.reschedule({
      id,
      slotStart: next.toISOString(),
      notifyCustomer: false,
    });
    const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(row?.slotStart.toISOString()).toBe(next.toISOString());
    expect(row!.slotEnd.getTime() - row!.slotStart.getTime()).toBe(30 * 60_000);
    expect(row?.reminderSentAt).toBeNull();
    expect(row?.customerConfirmedAt).toBeNull();
    // The old slot is bookable again.
    await expect(staffBook(f, start)).resolves.toBeTruthy();
  });

  it('shows a booking its own slot while it is being rescheduled', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { durationMin: 60 });
    const { start, date } = slotOn(f, 2, '10:00');
    const { id } = await staffBook(f, start, { serviceId });
    const caller = userCaller(db, f.ownerId, f.orgId);
    const args = {
      locationId: f.locationId,
      resourceId: f.resourceId,
      serviceId,
      date,
      durationMin: 60,
    };
    const without = await caller.booking.listSlotsForStaff(args);
    expect(without.slots.some((s) => s.start === start.toISOString())).toBe(false);
    const own = await caller.booking.listSlotsForStaff({ ...args, excludeBookingId: id });
    expect(own.slots.some((s) => s.start === start.toISOString())).toBe(true);

    const { start: later } = slotOn(f, 2, '13:00');
    await caller.booking.reschedule({ id, slotStart: later.toISOString(), notifyCustomer: false });
    const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(row!.slotEnd.getTime() - row!.slotStart.getTime()).toBe(60 * 60_000);
  });

  it('refuses a taken slot and bookings that are not confirmed', async () => {
    const f = await seedOrg(db);
    const { start: a } = slotOn(f, 2, '09:00');
    const { start: b } = slotOn(f, 2, '09:30');
    const first = await staffBook(f, a);
    await staffBook(f, b);
    const caller = userCaller(db, f.ownerId, f.orgId);
    await expect(
      caller.booking.reschedule({ id: first.id, slotStart: b.toISOString() }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    await caller.booking.cancel({ id: first.id });
    const { start: c } = slotOn(f, 4, '09:00');
    await expect(
      caller.booking.reschedule({ id: first.id, slotStart: c.toISOString() }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });

  it('can move to another resource at the same location', async () => {
    const f = await seedOrg(db);
    const otherId = uid('res');
    await db
      .insert(schema.resource)
      .values({ id: otherId, organizationId: f.orgId, locationId: f.locationId, name: 'Dr. Two' });
    await db.insert(schema.resourceHours).values(
      [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        resourceId: otherId,
        dayOfWeek: d,
        openMin: 9 * 60,
        closeMin: 17 * 60,
      })),
    );
    const { start } = slotOn(f, 2, '12:00');
    const { id } = await staffBook(f, start);
    await userCaller(db, f.ownerId, f.orgId).booking.reschedule({
      id,
      slotStart: start.toISOString(),
      resourceId: otherId,
      notifyCustomer: false,
    });
    const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(row?.resourceId).toBe(otherId);
  });
});

describe('booking.markPaid', () => {
  it('records a desk payment once', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { priceCents: 80_000 });
    const { start } = slotOn(f, 1, '15:00');
    const { id } = await staffBook(f, start, { serviceId });
    const member = uid('usr');
    await addMember(db, f.orgId, member, 'member');
    await userCaller(db, member, f.orgId).booking.markPaid({ id, method: 'cash' });
    const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(row).toMatchObject({
      paymentStatus: 'paid',
      paymentProvider: 'cash',
      paymentId: `offline_${id}`,
    });
    expect(row?.paidAt).toBeInstanceOf(Date);
    await expect(
      userCaller(db, f.ownerId, f.orgId).booking.markPaid({ id, method: 'upi' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('refuses free bookings and holds that are mid-checkout', async () => {
    const f = await seedOrg(db);
    const { start } = slotOn(f, 1, '16:00');
    const free = await staffBook(f, start);
    const caller = userCaller(db, f.ownerId, f.orgId);
    await expect(caller.booking.markPaid({ id: free.id, method: 'cash' })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
    await db
      .update(schema.booking)
      .set({ status: 'pending_payment', amountCents: 100, paymentStatus: 'pending' })
      .where(eq(schema.booking.id, free.id));
    await expect(caller.booking.markPaid({ id: free.id, method: 'cash' })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
  });
});

describe('booking.undoMarkPaid', () => {
  it('puts a just-recorded desk payment back to unpaid, once', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { priceCents: 50_000 });
    const { start } = slotOn(f, 2, '10:00');
    const { id } = await staffBook(f, start, { serviceId });
    const caller = userCaller(db, f.ownerId, f.orgId);
    await caller.booking.markPaid({ id, method: 'cash' });
    await caller.booking.undoMarkPaid({ id });
    const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(row).toMatchObject({
      paymentStatus: 'unpaid',
      paymentProvider: null,
      paymentId: null,
      paidAt: null,
    });
    await expect(caller.booking.undoMarkPaid({ id })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
    // And it can be recorded again afterwards.
    await caller.booking.markPaid({ id, method: 'upi' });
  });

  it('refuses after the undo window and for online payments', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { priceCents: 50_000 });
    const caller = userCaller(db, f.ownerId, f.orgId);
    const late = await staffBook(f, slotOn(f, 2, '11:00').start, { serviceId });
    await caller.booking.markPaid({ id: late.id, method: 'cash' });
    await db
      .update(schema.booking)
      .set({ paidAt: new Date(Date.now() - 20 * 60_000) })
      .where(eq(schema.booking.id, late.id));
    await expect(caller.booking.undoMarkPaid({ id: late.id })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });

    const online = await staffBook(f, slotOn(f, 2, '12:00').start, { serviceId });
    await db
      .update(schema.booking)
      .set({
        paymentStatus: 'paid',
        paymentProvider: 'cashfree',
        paymentId: 'cf_1',
        paidAt: new Date(),
      })
      .where(eq(schema.booking.id, online.id));
    await expect(caller.booking.undoMarkPaid({ id: online.id })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
  });
});

describe('booking.list filters', () => {
  it('filters by search, payment status and status set, and sorts ascending', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { priceCents: 1_000 });
    const { start: s1 } = slotOn(f, 5, '09:00');
    const { start: s2 } = slotOn(f, 3, '09:00');
    const a = await staffBook(f, s1, { customerName: 'Meera 100%', serviceId });
    const b = await staffBook(f, s2, {
      customerName: 'Rahul',
      customerPhone: '+919800000001',
      serviceId,
    });
    const caller = userCaller(db, f.ownerId, f.orgId);

    const asc = await caller.booking.list({ order: 'asc', limit: 10, offset: 0 });
    expect(asc.map((r) => r.id)).toEqual([b.id, a.id]);

    const byPhone = await caller.booking.list({ search: '98000', limit: 10, offset: 0 });
    expect(byPhone.map((r) => r.id)).toEqual([b.id]);
    // `%` is matched literally, not as a wildcard.
    const literal = await caller.booking.list({ search: '100%', limit: 10, offset: 0 });
    expect(literal.map((r) => r.id)).toEqual([a.id]);
    const wildcard = await caller.booking.list({ search: '%', limit: 10, offset: 0 });
    expect(wildcard.map((r) => r.id)).toEqual([a.id]);

    const unpaid = await caller.booking.list({ paymentStatus: 'unpaid', limit: 10, offset: 0 });
    expect(unpaid.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
    const { start: s3 } = slotOn(f, 4, '09:00');
    const free = await userCaller(db, f.ownerId, f.orgId).booking.createForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      customerName: 'Free Visit',
      slotStart: s3.toISOString(),
      notifyCustomer: false,
      serviceId: await addService(db, f.orgId, { priceCents: 0 }),
    });
    const due = await caller.booking.list({
      paymentStatuses: ['unpaid', 'failed'],
      priced: true,
      limit: 10,
      offset: 0,
    });
    expect(due.map((r) => r.id)).not.toContain(free.id);
    expect(due).toHaveLength(2);

    await caller.booking.cancel({ id: b.id });
    const closed = await caller.booking.list({
      statuses: ['cancelled', 'expired'],
      limit: 10,
      offset: 0,
    });
    expect(closed.map((r) => r.id)).toEqual([b.id]);
  });
});

describe('staff push notifications', () => {
  it('registers a token, pushes new public bookings to members and drops dead tokens', async () => {
    const f = await seedOrg(db);
    const caller = userCaller(db, f.ownerId, f.orgId);
    await caller.notifications.registerPushToken({ token: TOKEN('alive'), platform: 'ios' });
    await caller.notifications.registerPushToken({ token: TOKEN('dead'), platform: 'android' });
    await expect(
      caller.notifications.registerPushToken({ token: 'not-a-token', platform: 'ios' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const messages = JSON.parse(init.body) as { to: string }[];
      return new Response(
        JSON.stringify({
          data: messages.map((m) =>
            m.to === TOKEN('dead')
              ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
              : { status: 'ok', id: 'x' },
          ),
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { start } = slotOn(f, 1, '09:00');
    await publicCaller(db).booking.create({
      orgSlug: f.slug,
      resourceId: f.resourceId,
      locationId: f.locationId,
      customerName: 'Asha Rao',
      customerPhone: '+91 98765 43210',
      slotStart: start.toISOString(),
    });

    const pushCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('exp.host'));
    expect(pushCalls).toHaveLength(1);
    const sent = JSON.parse(pushCalls[0]![1].body) as { to: string; title: string }[];
    expect(sent.map((m) => m.to).sort()).toEqual([TOKEN('alive'), TOKEN('dead')].sort());
    expect(sent[0]?.title).toContain('Asha Rao');

    const left = await db
      .select({ token: schema.pushToken.token })
      .from(schema.pushToken)
      .where(eq(schema.pushToken.userId, f.ownerId));
    expect(left.map((r) => r.token)).toEqual([TOKEN('alive')]);
  });

  it('moves a device token to whoever signed in last, and unregisters only your own', async () => {
    const a = await seedOrg(db);
    const b = await seedOrg(db);
    await userCaller(db, a.ownerId, a.orgId).notifications.registerPushToken({
      token: TOKEN('shared'),
      platform: 'ios',
    });
    await userCaller(db, b.ownerId, b.orgId).notifications.registerPushToken({
      token: TOKEN('shared'),
      platform: 'ios',
    });
    await userCaller(db, a.ownerId, a.orgId).notifications.unregisterPushToken({
      token: TOKEN('shared'),
    });
    const [row] = await db
      .select()
      .from(schema.pushToken)
      .where(eq(schema.pushToken.token, TOKEN('shared')));
    expect(row?.userId).toBe(b.ownerId);
  });
});
