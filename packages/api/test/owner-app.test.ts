// Additive API surface used by the rebuilt owner web app: booking list
// filters and names, booking detail with its invoice, walk-ins recorded
// after the fact, the paged customer search and customer history names.

import { schema } from '@udyamflow/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDaysToDate, todayInTz, wallTimeToUtc } from '../src/lib/time';
import {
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

async function addLocation(f: Awaited<ReturnType<typeof seedOrg>>) {
  const locationId = uid('loc');
  const resourceId = uid('res');
  await db.insert(schema.location).values({
    id: locationId,
    organizationId: f.orgId,
    name: 'Second',
    timezone: f.timezone,
    currency: 'INR',
  });
  await db
    .insert(schema.resource)
    .values({ id: resourceId, organizationId: f.orgId, locationId, name: 'Dr. Two' });
  await db.insert(schema.resourceHours).values(
    [0, 1, 2, 3, 4, 5, 6].map((d) => ({
      resourceId,
      dayOfWeek: d,
      openMin: 0,
      closeMin: 24 * 60 - 30,
    })),
  );
  return { locationId, resourceId };
}

describe('booking.list (owner app additions)', () => {
  it('filters by location and returns service, team member and location names', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId, { priceCents: 50_000 });
    const second = await addLocation(f);
    const caller = userCaller(db, f.ownerId, f.orgId);
    await caller.booking.createForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      serviceId,
      customerName: 'Meera Shah',
      slotStart: slotOn(f, 1, '10:00').start.toISOString(),
      notifyCustomer: false,
    });
    await caller.booking.createForStaff({
      locationId: second.locationId,
      resourceId: second.resourceId,
      serviceId,
      customerName: 'Arjun Rao',
      slotStart: slotOn(f, 1, '11:00').start.toISOString(),
      notifyCustomer: false,
    });

    const all = await caller.booking.list({ order: 'asc', limit: 50, offset: 0 });
    expect(all).toHaveLength(2);

    const here = await caller.booking.list({
      locationId: f.locationId,
      order: 'asc',
      limit: 50,
      offset: 0,
    });
    expect(here).toHaveLength(1);
    expect(here[0]).toMatchObject({
      customerName: 'Meera Shah',
      serviceName: 'Consult',
      resourceName: 'Dr. Test',
      locationName: 'Main',
      timezone: f.timezone,
    });
  });
});

describe('booking.get (owner app additions)', () => {
  it('includes the invoice when one exists, null otherwise', async () => {
    const f = await seedOrg(db);
    const caller = userCaller(db, f.ownerId, f.orgId);
    const { id } = await caller.booking.createForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      customerName: 'Kabir Das',
      slotStart: slotOn(f, 2, '09:30').start.toISOString(),
      notifyCustomer: false,
    });
    expect((await caller.booking.get({ id })).invoice).toBeNull();

    await db.insert(schema.invoice).values({
      id: uid('inv'),
      organizationId: f.orgId,
      bookingId: id,
      provider: 'udyamflow',
      number: 'INV-1',
      status: 'paid',
      amountCents: 0,
      currency: 'INR',
      hostedUrl: 'https://example.com/invoice/1',
    });
    expect((await caller.booking.get({ id })).invoice).toMatchObject({
      number: 'INV-1',
      status: 'paid',
      provider: 'udyamflow',
    });
  });
});

describe('booking.listToday (owner app additions)', () => {
  it('carries the service name on each booking', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId);
    const caller = userCaller(db, f.ownerId, f.orgId);
    const { date, start } = slotOn(f, 1, '12:00');
    await caller.booking.createForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      serviceId,
      customerName: 'Priya N',
      slotStart: start.toISOString(),
      notifyCustomer: false,
    });
    const day = await caller.booking.listToday({ date, locationId: f.locationId });
    expect(day.bookings[0]?.serviceName).toBe('Consult');
  });
});

describe('walk-ins recorded after the fact (allowPast)', () => {
  it('offers and accepts a slot that already ended earlier today only when asked', async () => {
    const f = await seedOrg(db);
    const second = await addLocation(f);
    const caller = userCaller(db, f.ownerId, f.orgId);
    const today = todayInTz(f.timezone);
    // The first slot of the day (00:00), which has always ended by the time
    // this runs unless it's the first 30 minutes after midnight.
    const midnight = wallTimeToUtc(today, 0, f.timezone);
    if (Date.now() - midnight.getTime() < 60 * 60_000) return;

    const normal = await caller.booking.listSlotsForStaff({
      locationId: second.locationId,
      resourceId: second.resourceId,
      date: today,
    });
    expect(normal.slots.some((s) => s.start === midnight.toISOString())).toBe(false);

    const past = await caller.booking.listSlotsForStaff({
      locationId: second.locationId,
      resourceId: second.resourceId,
      date: today,
      allowPast: true,
    });
    expect(past.slots.some((s) => s.start === midnight.toISOString())).toBe(true);

    const input = {
      locationId: second.locationId,
      resourceId: second.resourceId,
      customerName: 'Walk In',
      slotStart: midnight.toISOString(),
      notifyCustomer: false,
    };
    await expect(caller.booking.createForStaff(input)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    const res = await caller.booking.createForStaff({ ...input, allowPast: true });
    expect(res.id).toMatch(/^bkg_/);
  });

  it('never opens earlier days', async () => {
    const f = await seedOrg(db);
    const caller = userCaller(db, f.ownerId, f.orgId);
    const yesterday = addDaysToDate(todayInTz(f.timezone), -1);
    const res = await caller.booking.listSlotsForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      date: yesterday,
      allowPast: true,
    });
    expect(res.slots).toEqual([]);
  });
});

describe('customer.search', () => {
  it('pages results and reports the total match count', async () => {
    const f = await seedOrg(db);
    await db.insert(schema.customer).values(
      Array.from({ length: 5 }, (_, i) => ({
        id: uid('cus'),
        organizationId: f.orgId,
        name: i < 3 ? `Patel ${i}` : `Shah ${i}`,
        phone: `+9198000000${i}${i}`,
      })),
    );
    const caller = userCaller(db, f.ownerId, f.orgId);

    const page1 = await caller.customer.search({ limit: 2, offset: 0 });
    expect(page1.total).toBe(5);
    expect(page1.items).toHaveLength(2);
    const page3 = await caller.customer.search({ limit: 2, offset: 4 });
    expect(page3.items).toHaveLength(1);

    const patels = await caller.customer.search({ query: 'patel', limit: 50, offset: 0 });
    expect(patels.total).toBe(3);
    // LIKE wildcards in the query are matched literally.
    const wild = await caller.customer.search({ query: '%', limit: 50, offset: 0 });
    expect(wild.total).toBe(0);
  });

  it('is scoped to the caller’s workspace', async () => {
    const a = await seedOrg(db);
    const b = await seedOrg(db);
    await db
      .insert(schema.customer)
      .values({ id: uid('cus'), organizationId: b.orgId, name: 'Other Tenant' });
    const res = await userCaller(db, a.ownerId, a.orgId).customer.search({
      query: 'Other',
      limit: 50,
      offset: 0,
    });
    expect(res.total).toBe(0);
  });
});

describe('customer.listBookings (owner app additions)', () => {
  it('returns service, team member and location names with the timezone', async () => {
    const f = await seedOrg(db);
    const serviceId = await addService(db, f.orgId);
    const caller = userCaller(db, f.ownerId, f.orgId);
    await caller.booking.createForStaff({
      locationId: f.locationId,
      resourceId: f.resourceId,
      serviceId,
      customerName: 'Nisha K',
      customerPhone: '+919811111111',
      slotStart: slotOn(f, 3, '14:00').start.toISOString(),
      notifyCustomer: false,
    });
    const { items } = await caller.customer.search({ query: 'Nisha', limit: 5, offset: 0 });
    const history = await caller.customer.listBookings({ id: items[0]!.id });
    expect(history[0]).toMatchObject({
      serviceName: 'Consult',
      resourceName: 'Dr. Test',
      locationName: 'Main',
      timezone: f.timezone,
    });
  });
});

describe('public contact details', () => {
  it('saves a phone with its country code and an email, and shows them publicly', async () => {
    const f = await seedOrg(db);
    const owner = userCaller(db, f.ownerId, f.orgId);
    await expect(owner.tenant.updateSettings({ publicPhone: '98765 43210' })).rejects.toThrow(
      /country code/,
    );
    await expect(owner.tenant.updateSettings({ publicEmail: 'not-an-email' })).rejects.toThrow();
    await owner.tenant.updateSettings({
      publicPhone: '+91 98765 43210',
      publicEmail: 'Desk@Clinic.Example',
    });
    const brand = await publicCaller(db).tenant.publicBranding({ orgSlug: f.slug });
    expect(brand).toMatchObject({
      publicPhone: '+91 98765 43210',
      publicEmail: 'desk@clinic.example',
    });
    await owner.tenant.updateSettings({ publicPhone: '', publicEmail: null });
    const cleared = await publicCaller(db).tenant.publicBranding({ orgSlug: f.slug });
    expect(cleared).toMatchObject({ publicPhone: null, publicEmail: null });
  });
});
