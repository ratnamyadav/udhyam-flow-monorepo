import { schema } from '@udyamflow/db';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { hasCustomerContact } from '../src/lib/contact';
import { dayOfWeek } from '../src/lib/time';
import { createTestDb, publicCaller, seedOrg, slotOn } from './helpers/harness';

// Public booking page: contact requirement on booking.create and the
// batched availableDays query behind the date strip.

type Db = Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

beforeAll(async () => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.CASHFREE_CLIENT_ID;
  delete process.env.CASHFREE_CLIENT_SECRET;
  db = await createTestDb();
});

describe('hasCustomerContact', () => {
  it('accepts an email or a phone with at least 6 digits', () => {
    expect(hasCustomerContact({ customerEmail: 'a@b.co' })).toBe(true);
    expect(hasCustomerContact({ customerPhone: '+91 98765 43210' })).toBe(true);
    expect(hasCustomerContact({})).toBe(false);
    expect(hasCustomerContact({ customerPhone: '   ' })).toBe(false);
    expect(hasCustomerContact({ customerPhone: '+91 12' })).toBe(false);
  });
});

describe('booking.create contact requirement', () => {
  it('refuses a booking with a name only', async () => {
    const f = await seedOrg(db);
    await expect(
      publicCaller(db).booking.create({
        orgSlug: f.slug,
        resourceId: f.resourceId,
        locationId: f.locationId,
        customerName: 'Name Only',
        slotStart: slotOn(f, 1, '10:00').start.toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('accepts a phone number without an email', async () => {
    const f = await seedOrg(db);
    const res = await publicCaller(db).booking.create({
      orgSlug: f.slug,
      resourceId: f.resourceId,
      locationId: f.locationId,
      customerName: 'Phone Only',
      customerPhone: '98765 43210',
      slotStart: slotOn(f, 1, '10:00').start.toISOString(),
    });
    expect(res.status).toBe('confirmed');
  });
});

describe('booking.availableDays', () => {
  it('counts free times per day and reports closed and fully booked days as 0', async () => {
    const f = await seedOrg(db);
    const day1 = slotOn(f, 1, '09:00').date;
    const day2 = slotOn(f, 2, '09:00').date;
    // Day 2 closed: drop its weekday's hours.
    await db
      .delete(schema.resourceHours)
      .where(
        and(
          eq(schema.resourceHours.resourceId, f.resourceId),
          eq(schema.resourceHours.dayOfWeek, dayOfWeek(day2)),
        ),
      );
    // Day 1: one booking at 10:00 takes one 30-minute slot of 16.
    await publicCaller(db).booking.create({
      orgSlug: f.slug,
      resourceId: f.resourceId,
      locationId: f.locationId,
      customerName: 'Asha Rao',
      customerEmail: 'asha@example.com',
      slotStart: slotOn(f, 1, '10:00').start.toISOString(),
    });

    const res = await publicCaller(db).booking.availableDays({
      orgSlug: f.slug,
      resourceId: f.resourceId,
      locationId: f.locationId,
      from: day1,
      days: 2,
    });
    expect(res.timezone).toBe('Asia/Kolkata');
    expect(res.days).toEqual([
      { date: day1, count: 15 },
      { date: day2, count: 0 },
    ]);

    // Agrees with listSlots for the same day.
    const slots = await publicCaller(db).booking.listSlots({
      orgSlug: f.slug,
      resourceId: f.resourceId,
      locationId: f.locationId,
      date: day1,
    });
    expect(slots.slots).toHaveLength(15);
  });

  it('drops days beyond the 90-day horizon and unknown businesses', async () => {
    const f = await seedOrg(db);
    const res = await publicCaller(db).booking.availableDays({
      orgSlug: f.slug,
      resourceId: f.resourceId,
      locationId: f.locationId,
      from: slotOn(f, 85, '09:00').date,
      days: 10,
    });
    expect(res.days).toHaveLength(6);
    const none = await publicCaller(db).booking.availableDays({
      orgSlug: 'no-such-business',
      resourceId: f.resourceId,
      locationId: f.locationId,
      from: slotOn(f, 1, '09:00').date,
      days: 3,
    });
    expect(none.days).toEqual([]);
  });
});

describe('booking.onlinePayment', () => {
  it('reports no online payment when no gateway is configured', async () => {
    const res = await publicCaller(db).booking.onlinePayment({ currencies: ['inr', 'USD'] });
    expect(res).toEqual({ INR: false, USD: false });
  });
});
