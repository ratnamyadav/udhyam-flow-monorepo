// Prepares the App Store / Google Play review account. Run it right before
// every submission (and after a reviewer has used "Delete account"):
//
//   pnpm db:seed && pnpm db:seed-review
//
// What it does, idempotently:
//   • Dr. Patel's Family Clinic (patel-clinic) gets a demo owner, open hours
//     every day (reviewers test at weekends too), a free service so the
//     customer flow can be finished without paying, and a fresh trial so its
//     booking page is never paused for billing.
//   • REVIEW_LOGIN_EMAIL (default appreview@udyamflow.com) is created if
//     missing and made an *admin* — not the owner — of the clinic. Deleting
//     that account in the app therefore only removes the reviewer's login;
//     the clinic and its demo data stay for the next review.
//   • The previous demo bookings are replaced by a realistic schedule
//     around today (India time): past visits, today's list, upcoming days.
//
// The fixed sign-in code comes from REVIEW_LOGIN_CODE on the server (see
// packages/auth/src/review-login.ts); it goes into the store consoles, never
// into this repo.

import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { isConflictError } from './atomic';
import { db } from './client';
import { env } from './env';
import {
  booking,
  location,
  member,
  organization,
  resource,
  resourceHours,
  service,
  user,
} from './schema';

const ORG_ID = 'org_patel';
const LOCATION_ID = 'loc_patel';
const OWNER_ID = 'usr_demo_patel_owner';
const OWNER_EMAIL = 'demo-owner@udyamflow.com';
const DEMO_SOURCE = 'demo';
// Asia/Kolkata has no DST, so a fixed offset is exact.
const IST_OFFSET_MIN = 330;

const SERVICES = [
  { key: 'general', name: 'General consultation', durationMin: 30, priceCents: 80_000 },
  { key: 'followup', name: 'Follow-up visit', durationMin: 30, priceCents: 40_000 },
  { key: 'video', name: 'Video consultation', durationMin: 30, priceCents: 60_000, isOnline: true },
  // Free, so a reviewer can complete a customer booking without paying.
  { key: 'checkin', name: 'Quick check-in (free)', durationMin: 30, priceCents: 0 },
] as const;

const PEOPLE = [
  ['Priya Nair', 'priya.nair@example.com', '+919800000101'],
  ['Ananya Rao', 'ananya.rao@example.com', '+919800000102'],
  ['Sneha Kulkarni', 'sneha.k@example.com', '+919800000103'],
  ['Rahul Deshpande', 'rahul.d@example.com', '+919800000104'],
  ['Fatima Shaikh', 'fatima.s@example.com', '+919800000105'],
  ['Karan Malhotra', 'karan.m@example.com', '+919800000106'],
  ['Meera Joshi', 'meera.j@example.com', '+919800000107'],
  ['Aditya Singh', 'aditya.s@example.com', '+919800000108'],
] as const;

function istToday(): string {
  return new Date(Date.now() + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function istInstant(date: string, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  return new Date(utcMidnight + (h * 60 + m - IST_OFFSET_MIN) * 60_000);
}

async function main() {
  const reviewEmail = (env.REVIEW_LOGIN_EMAIL ?? 'appreview@udyamflow.com').trim().toLowerCase();
  if (!env.REVIEW_LOGIN_CODE) {
    console.warn('! REVIEW_LOGIN_CODE is not set: the reviewer will not be able to sign in.');
  }

  const [org] = await db.select().from(organization).where(eq(organization.id, ORG_ID));
  if (!org) throw new Error(`${ORG_ID} is missing — run \`pnpm db:seed\` first.`);

  // Fresh trial: public booking is never paused for billing during review.
  await db.update(organization).set({ createdAt: new Date() }).where(eq(organization.id, ORG_ID));

  // --- People ---------------------------------------------------------------
  await db
    .insert(user)
    .values({ id: OWNER_ID, name: 'Dr. Anika Patel', email: OWNER_EMAIL, emailVerified: true })
    .onConflictDoNothing();
  await ensureMember(OWNER_ID, 'owner');

  const [existingReviewer] = await db.select().from(user).where(eq(user.email, reviewEmail));
  const reviewerId = existingReviewer?.id ?? `usr_review_${randomUUID().slice(0, 8)}`;
  if (!existingReviewer) {
    await db
      .insert(user)
      .values({ id: reviewerId, name: 'App Review', email: reviewEmail, emailVerified: true });
  }
  await ensureMember(reviewerId, 'admin');

  // --- Catalog --------------------------------------------------------------
  const resources = await db
    .select()
    .from(resource)
    .where(and(eq(resource.organizationId, ORG_ID), isNull(resource.archivedAt)));
  if (!resources.length) throw new Error('The demo clinic has no resources — run `pnpm db:seed`.');
  for (const r of resources) {
    for (let day = 0; day <= 6; day++) {
      await db
        .insert(resourceHours)
        .values({ resourceId: r.id, dayOfWeek: day, openMin: 9 * 60, closeMin: 18 * 60 })
        .onConflictDoUpdate({
          target: [resourceHours.resourceId, resourceHours.dayOfWeek],
          set: { openMin: 9 * 60, closeMin: 18 * 60 },
        });
    }
  }

  const serviceIds: Record<(typeof SERVICES)[number]['key'], string> = {
    general: '',
    followup: '',
    video: '',
    checkin: '',
  };
  for (const s of SERVICES) {
    const id = `svc_demo_patel_${s.key}`;
    await db
      .insert(service)
      .values({
        id,
        organizationId: ORG_ID,
        name: s.name,
        durationMin: s.durationMin,
        priceCents: s.priceCents,
        currency: 'INR',
        sacCode: '999312',
        gstExempt: true, // healthcare services are GST-exempt
        isOnline: 'isOnline' in s ? s.isOnline : false,
      })
      .onConflictDoUpdate({ target: service.id, set: { archivedAt: null } });
    serviceIds[s.key] = id;
  }

  // --- Bookings -------------------------------------------------------------
  await db
    .delete(booking)
    .where(and(eq(booking.organizationId, ORG_ID), eq(booking.source, DEMO_SOURCE)));

  const today = istToday();
  type Plan = {
    day: number;
    at: string;
    who: number;
    svc: keyof typeof serviceIds;
    status: 'confirmed' | 'completed' | 'no_show' | 'cancelled';
    paid: boolean;
  };
  const plan: Plan[] = [
    // Earlier this week.
    { day: -2, at: '10:00', who: 0, svc: 'general', status: 'completed', paid: true },
    { day: -2, at: '11:30', who: 3, svc: 'followup', status: 'no_show', paid: false },
    { day: -1, at: '09:30', who: 5, svc: 'general', status: 'completed', paid: true },
    { day: -1, at: '16:00', who: 6, svc: 'video', status: 'cancelled', paid: false },
    // Today: a full day, mostly paid, one owing at the desk.
    { day: 0, at: '09:30', who: 0, svc: 'general', status: 'confirmed', paid: true },
    { day: 0, at: '10:30', who: 1, svc: 'followup', status: 'confirmed', paid: true },
    { day: 0, at: '11:30', who: 2, svc: 'general', status: 'confirmed', paid: true },
    { day: 0, at: '12:30', who: 3, svc: 'video', status: 'confirmed', paid: true },
    { day: 0, at: '14:30', who: 4, svc: 'general', status: 'confirmed', paid: false },
    { day: 0, at: '15:30', who: 5, svc: 'followup', status: 'confirmed', paid: true },
    { day: 0, at: '17:00', who: 7, svc: 'checkin', status: 'confirmed', paid: false },
    // Coming up.
    { day: 1, at: '10:00', who: 6, svc: 'general', status: 'confirmed', paid: true },
    { day: 1, at: '15:00', who: 2, svc: 'followup', status: 'confirmed', paid: false },
    { day: 2, at: '11:00', who: 4, svc: 'video', status: 'confirmed', paid: true },
    { day: 3, at: '09:30', who: 1, svc: 'general', status: 'confirmed', paid: true },
  ];

  let created = 0;
  for (const [i, p] of plan.entries()) {
    const svc = SERVICES.find((s) => s.key === p.svc)!;
    const res = resources[i % resources.length]!;
    const start = istInstant(addDays(today, p.day), p.at);
    const [name, email, phone] = PEOPLE[p.who]!;
    const priced = svc.priceCents > 0;
    try {
      await db.insert(booking).values({
        id: `bkg_${randomUUID()}`,
        organizationId: ORG_ID,
        locationId: LOCATION_ID,
        resourceId: res.id,
        serviceId: serviceIds[p.svc],
        customerName: name,
        customerEmail: email,
        customerPhone: phone,
        slotStart: start,
        slotEnd: new Date(start.getTime() + svc.durationMin * 60_000),
        status: p.status,
        amountCents: svc.priceCents,
        currency: 'INR',
        paymentStatus: priced && p.paid ? 'paid' : 'unpaid',
        paymentProvider: priced && p.paid ? 'cashfree' : null,
        paidAt: priced && p.paid ? start : null,
        // Demo rows are never refunded through a gateway, so no payment id.
        source: DEMO_SOURCE,
        serviceSnapshot: {
          name: svc.name,
          gstRateBps: 0,
          gstExempt: true,
          sacCode: '999312',
        },
        meetingUrl: 'isOnline' in svc ? `https://meet.jit.si/udyamflow-demo-${i}` : null,
        cancelReason: p.status === 'cancelled' ? 'Customer asked to cancel' : null,
      });
      created++;
    } catch (err) {
      // A booking the reviewer made already sits in that slot — keep theirs.
      if (!isConflictError(err)) throw err;
    }
  }

  const [loc] = await db.select().from(location).where(eq(location.id, LOCATION_ID));
  console.log(`✓ Review workspace: ${org.name} (/${org.slug}) · ${loc?.name ?? LOCATION_ID}`);
  console.log(`✓ Reviewer ${reviewEmail} is an admin; owner is ${OWNER_EMAIL}`);
  console.log(`✓ ${created}/${plan.length} demo bookings around ${today} (IST)`);
}

async function ensureMember(userId: string, role: 'owner' | 'admin') {
  const [existing] = await db
    .select()
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, ORG_ID)));
  if (existing) {
    if (existing.role !== role)
      await db.update(member).set({ role }).where(eq(member.id, existing.id));
    return;
  }
  await db
    .insert(member)
    .values({ id: `mem_${randomUUID()}`, userId, organizationId: ORG_ID, role });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
