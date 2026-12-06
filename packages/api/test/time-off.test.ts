import { beforeAll, describe, expect, it } from 'vitest';
import {
  addMember,
  createTestDb,
  publicCaller,
  seedOrg,
  slotOn,
  uid,
  userCaller,
} from './helpers/harness';

// Time off (ported from feat/agent-mcp): blocked time hides slots on every
// booking path and reports bookings already inside the window.

type Db = Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

beforeAll(async () => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.CASHFREE_CLIENT_ID;
  db = await createTestDb();
});

const publicSlots = (f: Awaited<ReturnType<typeof seedOrg>>, date: string) =>
  publicCaller(db)
    .booking.listSlots({
      orgSlug: f.slug,
      locationId: f.locationId,
      resourceId: f.resourceId,
      date,
    })
    .then((r) => r.slots.map((s) => s.displayTime));

describe('timeOff', () => {
  it('hides slots everywhere, blocks booking and reports existing bookings', async () => {
    const f = await seedOrg(db);
    const staff = userCaller(db, f.ownerId, f.orgId);
    const { date, start } = slotOn(f, 3, '10:00');
    const existing = await staff.booking.createForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      customerName: 'Already Booked',
      slotStart: slotOn(f, 3, '12:00').start.toISOString(),
      notifyCustomer: false,
    });

    // Single-location business: no location or resource needed.
    const off = await staff.timeOff.add({
      startDate: date,
      startTime: '10:00',
      endTime: '13:00',
      reason: 'Lunch & errands',
    });
    expect(off.conflicts.map((c) => c.id)).toEqual([existing.id]);

    const times = await publicSlots(f, date);
    expect(times).toContain('09:30');
    expect(times).not.toContain('10:00');
    expect(times).not.toContain('12:30');
    expect(times).toContain('13:00');

    await expect(
      publicCaller(db).booking.create({
        orgSlug: f.slug,
        resourceId: f.resourceId,
        locationId: f.locationId,
        customerName: 'Asha Rao',
        customerPhone: '+91 98765 43210',
        slotStart: start.toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // Staff can't book over it either.
    const staffSlots = await staff.booking.listSlotsForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      date,
    });
    expect(staffSlots.slots.map((s) => s.displayTime)).not.toContain('11:00');
    await expect(
      staff.booking.createForStaff({
        locationId: f.locationId,
        resourceId: f.resourceId,
        customerName: 'Walk In',
        slotStart: slotOn(f, 3, '11:00').start.toISOString(),
        notifyCustomer: false,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    expect((await staff.timeOff.list()).map((t) => t.id)).toContain(off.id);
    await staff.timeOff.remove({ id: off.id });
    expect(await publicSlots(f, date)).toContain('10:00');
  });

  it('a whole-day closure blocks every resource; other workspaces cannot remove it', async () => {
    const f = await seedOrg(db);
    const other = await seedOrg(db);
    const { date } = slotOn(f, 4, '09:00');
    const off = await userCaller(db, f.ownerId, f.orgId).timeOff.add({
      locationId: f.locationId,
      startDate: date,
    });
    expect(await publicSlots(f, date)).toEqual([]);
    await expect(
      userCaller(db, other.ownerId, other.orgId).timeOff.remove({ id: off.id }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('members can block one person but not close a whole location', async () => {
    const f = await seedOrg(db);
    const memberId = uid('usr');
    await addMember(db, f.orgId, memberId, 'member');
    const member = userCaller(db, memberId, f.orgId);
    const { date } = slotOn(f, 5, '09:00');

    await expect(member.timeOff.add({ startDate: date })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const own = await member.timeOff.add({ resourceId: f.resourceId, startDate: date });
    expect(own.conflicts).toEqual([]);

    const closure = await userCaller(db, f.ownerId, f.orgId).timeOff.add({
      locationId: f.locationId,
      startDate: slotOn(f, 6, '09:00').date,
    });
    await expect(member.timeOff.remove({ id: closure.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await member.timeOff.remove({ id: own.id });
  });

  it('rejects an end before the start and spans over a year', async () => {
    const f = await seedOrg(db);
    const staff = userCaller(db, f.ownerId, f.orgId);
    const { date } = slotOn(f, 2, '09:00');
    await expect(
      staff.timeOff.add({ startDate: date, startTime: '15:00', endTime: '14:00' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      staff.timeOff.add({ startDate: date, endDate: slotOn(f, 400, '09:00').date }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
