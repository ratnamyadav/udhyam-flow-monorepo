// B5: an invoice must never be created twice at the provider, whatever fails
// halfway (send timing out, a crash between steps, a retried click).
import { type Db, schema } from '@udyamflow/db';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { issueInvoiceForBooking } from '../src/invoicing/issue';
import { addService, createTestDb, publicCaller, seedOrg, slotOn } from './helpers/harness';

const created: string[] = [];
let failSend = 0;
const invoices = new Map<string, { id: string; status: string; total: number; customer: string }>();

const fakeStripe = {
  customers: {
    list: vi.fn(async () => ({ data: [{ id: 'cus_1' }] })),
    create: vi.fn(async () => ({ id: 'cus_1' })),
  },
  invoices: {
    list: vi.fn(async () => ({ data: [] as unknown[] })),
    create: vi.fn(async () => {
      const id = `in_${created.length + 1}`;
      created.push(id);
      invoices.set(id, { id, status: 'draft', total: 0, customer: 'cus_1' });
      return { id };
    }),
    retrieve: vi.fn(async (id: string) => ({ ...invoices.get(id)!, number: `N-${id}` })),
    finalizeInvoice: vi.fn(async (id: string) => {
      const inv = invoices.get(id)!;
      inv.status = 'open';
      return { ...inv, number: `N-${id}`, hosted_invoice_url: `https://pay/${id}` };
    }),
    sendInvoice: vi.fn(async (id: string) => {
      if (failSend > 0) {
        failSend--;
        throw new Error('timeout');
      }
      return { ...invoices.get(id)!, number: `N-${id}`, hosted_invoice_url: `https://pay/${id}` };
    }),
    pay: vi.fn(async (id: string) => {
      const inv = invoices.get(id)!;
      inv.status = 'paid';
      return { ...inv, number: `N-${id}` };
    }),
  },
  invoiceItems: {
    create: vi.fn(async (p: { invoice: string; amount: number }) => {
      invoices.get(p.invoice)!.total = p.amount;
      return { id: 'ii' };
    }),
  },
};
vi.mock('../src/stripe', () => ({ getStripe: () => fakeStripe }));

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(() => {
  failSend = 0;
  vi.clearAllMocks();
});

async function stripeBooking() {
  const f = await seedOrg(db);
  await db
    .update(schema.tenantSettings)
    .set({
      invoiceProvider: 'stripe',
      stripeAccountId: `acct_${f.orgId}`,
      stripeChargesEnabled: true,
    })
    .where(eq(schema.tenantSettings.organizationId, f.orgId));
  const serviceId = await addService(db, f.orgId, { priceCents: 1500 });
  const { start } = slotOn(f, 2, '11:00');
  const b = await publicCaller(db).booking.create({
    orgSlug: f.slug,
    locationId: f.locationId,
    resourceId: f.resourceId,
    serviceId,
    customerName: 'Meera Iyer',
    customerEmail: 'meera@example.com',
    customerPhone: '+91 98765 43211',
    slotStart: start.toISOString(),
  });
  return { orgId: f.orgId, bookingId: b.id };
}

const row = (bookingId: string) =>
  db
    .select()
    .from(schema.invoice)
    .where(eq(schema.invoice.bookingId, bookingId))
    .then((r) => r[0]);

it('keeps an invoice whose send failed and finishes it on retry without creating another', async () => {
  const { orgId, bookingId } = await stripeBooking();
  failSend = 1;
  await expect(
    issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: true }),
  ).rejects.toThrow(/won't be created twice/);

  const kept = await row(bookingId);
  expect(kept?.status).toBe('draft');
  expect(kept?.externalId).toBe(created.at(-1));
  const before = created.length;
  const finalized = fakeStripe.invoices.finalizeInvoice.mock.calls.length;

  const done = await issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: true });
  expect(created.length).toBe(before);
  expect(done.externalId).toBe(kept?.externalId);
  expect(done.status).toBe('open');
  // The retry found it already finalized, so it wasn't finalized twice.
  expect(fakeStripe.invoices.finalizeInvoice.mock.calls.length).toBe(finalized);
  expect(fakeStripe.invoices.sendInvoice).toHaveBeenCalledTimes(2);
});

it('resumes a stale claim that already has a provider invoice instead of discarding it', async () => {
  const { orgId, bookingId } = await stripeBooking();
  const first = await issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: false });
  // Simulate a process that died after saving the provider id.
  await db
    .update(schema.invoice)
    .set({ status: 'pending', updatedAt: new Date(Date.now() - 10 * 60_000) })
    .where(eq(schema.invoice.id, first.id));
  const before = created.length;

  const again = await issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: false });
  expect(created.length).toBe(before);
  expect(again.id).toBe(first.id);
  expect(again.externalId).toBe(first.externalId);
  expect(again.status).not.toBe('pending');
});

it('finds an invoice an interrupted attempt created before its id was saved', async () => {
  const { orgId, bookingId } = await stripeBooking();
  invoices.set('in_orphan', { id: 'in_orphan', status: 'draft', total: 1500, customer: 'cus_1' });
  fakeStripe.invoices.list.mockResolvedValueOnce({
    data: [{ ...invoices.get('in_orphan')!, metadata: { bookingId }, number: null }],
  });
  const before = created.length;

  const inv = await issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: true });
  expect(created.length).toBe(before);
  expect(inv.externalId).toBe('in_orphan');
  expect(inv.status).toBe('open');
  expect(fakeStripe.invoiceItems.create).not.toHaveBeenCalled();
});

it('releases the claim when nothing was created, so a retry can issue', async () => {
  const { orgId, bookingId } = await stripeBooking();
  fakeStripe.invoices.create.mockRejectedValueOnce(new Error('card_declined'));
  await expect(
    issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: true }),
  ).rejects.toThrow();
  expect(await row(bookingId)).toBeUndefined();

  const inv = await issueInvoiceForBooking(db, { organizationId: orgId, bookingId, send: true });
  expect(inv.status).toBe('open');
});
