import { schema } from '@udyamflow/db';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  bookingManagementToken,
  bookingManagementUrl,
  verifyBookingManagementToken,
} from '../src/booking-management';
import { createTestDb, publicCaller, seedOrg, slotOn } from './helpers/harness';

// Customer manage-booking links (ported from feat/agent-mcp, plus the
// paid-booking and membership-credit fixes).

type Db = Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = 'test-secret-for-manage-links-at-least-32-chars';
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.CASHFREE_CLIENT_ID;
  db = await createTestDb();
});

async function book(f: Awaited<ReturnType<typeof seedOrg>>, daysAhead: number, hhmm: string) {
  const res = await publicCaller(db).booking.create({
    orgSlug: f.slug,
    resourceId: f.resourceId,
    locationId: f.locationId,
    customerName: 'Asha Rao',
    customerPhone: '+91 98765 43210',
    slotStart: slotOn(f, daysAhead, hhmm).start.toISOString(),
  });
  const [row] = await db.select().from(schema.booking).where(eq(schema.booking.id, res.id));
  return { id: row!.id, token: bookingManagementToken(row!.id, row!.slotStart)! };
}

describe('manage-booking token', () => {
  it('verifies only for its own booking and only until 24 h after the start', () => {
    const start = new Date('2030-01-10T10:00:00Z');
    const token = bookingManagementToken('bkg_a', start)!;
    expect(verifyBookingManagementToken('bkg_a', token, start.getTime())).toBe(true);
    expect(verifyBookingManagementToken('bkg_b', token, start.getTime())).toBe(false);
    expect(verifyBookingManagementToken('bkg_a', token, start.getTime() + 25 * 60 * 60_000)).toBe(
      false,
    );
    expect(verifyBookingManagementToken('bkg_a', `${token.slice(0, -1)}x`, start.getTime())).toBe(
      false,
    );
    expect(bookingManagementUrl('bkg_a', start)).toContain('/manage-booking?booking=bkg_a&token=');
  });

  it('is never issued with a weak secret', () => {
    const saved = process.env.BETTER_AUTH_SECRET;
    // Long enough for the env schema (16+), too short to sign links with (32+).
    process.env.BETTER_AUTH_SECRET = 'twenty-chars-secret!';
    try {
      expect(bookingManagementToken('bkg_a', new Date())).toBeNull();
    } finally {
      process.env.BETTER_AUTH_SECRET = saved;
    }
  });
});

describe('customer self-service', () => {
  it('refuses a bad or borrowed token', async () => {
    const f = await seedOrg(db);
    const a = await book(f, 3, '10:00');
    const b = await book(f, 3, '11:00');
    await expect(
      publicCaller(db).booking.manageStatus({ bookingId: a.id, token: b.token }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      publicCaller(db).booking.cancelPublic({ bookingId: a.id, token: 'nope' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('moves a booking to a free time and cancels it', async () => {
    const f = await seedOrg(db);
    const { id, token } = await book(f, 3, '10:00');
    const caller = publicCaller(db);

    const status = await caller.booking.manageStatus({ bookingId: id, token });
    expect(status).toMatchObject({
      canReschedule: true,
      canCancel: true,
      cannotChangeReason: null,
    });

    const { date } = slotOn(f, 4, '09:00');
    const slots = await caller.booking.managementSlots({ bookingId: id, token, date });
    const target = slots.slots.find((s) => s.displayTime === '14:00')!;
    await caller.booking.reschedulePublic({ bookingId: id, token, slotStart: target.start });
    const [moved] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(moved!.slotStart.toISOString()).toBe(target.start);
    expect(moved!.reminderSentAt).toBeNull();

    // The old link still identifies the booking, so it can cancel too.
    await caller.booking.cancelPublic({ bookingId: id, token });
    const [cancelled] = await db.select().from(schema.booking).where(eq(schema.booking.id, id));
    expect(cancelled!.status).toBe('cancelled');
    expect((await caller.booking.manageStatus({ bookingId: id, token })).canCancel).toBe(false);
  });

  it('refuses a time that is already taken', async () => {
    const f = await seedOrg(db);
    const mine = await book(f, 5, '10:00');
    await book(f, 5, '11:00');
    await expect(
      publicCaller(db).booking.reschedulePublic({
        ...{ bookingId: mine.id, token: mine.token },
        slotStart: slotOn(f, 5, '11:00').start.toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('will not cancel a paid booking online (the business must refund)', async () => {
    const f = await seedOrg(db);
    const { id, token } = await book(f, 3, '15:00');
    await db.update(schema.booking).set({ paymentStatus: 'paid' }).where(eq(schema.booking.id, id));

    const status = await publicCaller(db).booking.manageStatus({ bookingId: id, token });
    expect(status.canCancel).toBe(false);
    expect(status.canReschedule).toBe(true);
    expect(status.cannotChangeReason).toMatch(/refund/);
    await expect(
      publicCaller(db).booking.cancelPublic({ bookingId: id, token }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });
});
