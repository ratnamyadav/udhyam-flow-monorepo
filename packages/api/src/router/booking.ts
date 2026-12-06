import { randomUUID } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import {
  atomic,
  BOOKING_STATUSES,
  type BookingStatus,
  type Db,
  isConflictError,
  PAYMENT_STATUSES,
  SLOT_BLOCKING_STATUSES,
  schema,
} from '@udyamflow/db';
import { PROFESSIONS, type ProfessionId } from '@udyamflow/tokens';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  notInArray,
  or,
} from 'drizzle-orm';
import { z } from 'zod';
import { locationBillingAccess } from '../billing/service';
import { verifyBookingManagementToken } from '../booking-management';
import { syncInvoicePayment } from '../invoicing/issue';
import { hasCustomerContact } from '../lib/contact';
import { log } from '../lib/log';
import { generateSlots, type Interval, overlaps, type Slot } from '../lib/slots';
import {
  addDaysToDate,
  dayOfWeek,
  dayWindowUtc,
  formatInTz,
  isValidDateStr,
  todayInTz,
} from '../lib/time';
import { dateStr, escapeLike } from '../lib/validate';
import {
  contactMatchesMember,
  insertCoveredBooking,
  membershipBenefit,
  releaseMembershipCredit,
} from '../memberships/credits';
import { notifyCancelled, notifyConfirmed, referenceCodeFor } from '../notify';
import { resolveMeetingUrl } from '../online';
import { deliverOutbox, outboxInsert } from '../outbox';
import { expireStaleHolds, refundBooking } from '../payments/lifecycle';
import { HOLD_MINUTES, pickProvider } from '../payments/providers';
import { notifyStaff } from '../push';
import { enforceRateLimit, ipKeyFromHeaders } from '../rate-limit';
import { sanitizeSource } from '../source';
import { publicProcedure, router, runAfterResponse, tenantProcedure } from '../trpc';
import { upsertCustomer } from './customer';
import { timeOffIntervals } from './time-off';

/** How staff can record a payment taken at the desk. */
export const OFFLINE_PAYMENT_METHODS = ['cash', 'upi', 'card', 'other'] as const;

// How far ahead customers can book, in days.
const BOOKING_HORIZON_DAYS = 90;

type Bookable = {
  orgId: string;
  orgName: string;
  timezone: string;
  locationId: string;
  resourceId: string;
  resourceName: string;
  resourceMeetingUrl: string | null;
  service: typeof schema.service.$inferSelect | null;
  // Services this resource offers. When non-zero, a booking must pick one —
  // otherwise a paid service could be skipped entirely.
  eligibleServiceCount: number;
  slotMin: number;
};

type Resolved =
  | { ok: true; value: Bookable }
  | { ok: false; code: 'NOT_FOUND' | 'BAD_REQUEST'; message: string };

// Resolves and cross-checks every id a public caller hands us: the location,
// resource and service must all belong to the org named by the slug, the
// resource must sit at that location, and it must offer that service.
async function resolveBookable(
  db: Db,
  input: { orgSlug: string; locationId: string; resourceId: string; serviceId?: string },
): Promise<Resolved> {
  const [org] = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      profession: schema.tenantSettings.profession,
    })
    .from(schema.organization)
    .leftJoin(
      schema.tenantSettings,
      eq(schema.tenantSettings.organizationId, schema.organization.id),
    )
    .where(eq(schema.organization.slug, input.orgSlug));
  if (!org) return { ok: false, code: 'NOT_FOUND', message: 'Business not found.' };

  const [resource] = await db
    .select({
      id: schema.resource.id,
      name: schema.resource.name,
      meetingUrl: schema.resource.meetingUrl,
      locationId: schema.location.id,
      timezone: schema.location.timezone,
    })
    .from(schema.resource)
    .innerJoin(schema.location, eq(schema.location.id, schema.resource.locationId))
    .where(
      and(
        eq(schema.resource.id, input.resourceId),
        eq(schema.resource.organizationId, org.id),
        isNull(schema.resource.archivedAt),
        eq(schema.location.id, input.locationId),
        isNull(schema.location.archivedAt),
      ),
    );
  if (!resource) {
    return { ok: false, code: 'NOT_FOUND', message: 'That provider is not available here.' };
  }

  const services = await db
    .select()
    .from(schema.service)
    .where(and(eq(schema.service.organizationId, org.id), isNull(schema.service.archivedAt)));
  const links =
    services.length > 0
      ? await db
          .select()
          .from(schema.serviceResource)
          .where(
            inArray(
              schema.serviceResource.serviceId,
              services.map((s) => s.id),
            ),
          )
      : [];
  // A service with no linked resources is offered by every resource.
  const eligible = services.filter((s) => {
    const linked = links.filter((l) => l.serviceId === s.id);
    return linked.length === 0 || linked.some((l) => l.resourceId === resource.id);
  });

  let service: Bookable['service'] = null;
  if (input.serviceId) {
    service = eligible.find((s) => s.id === input.serviceId) ?? null;
    if (!service) {
      return { ok: false, code: 'BAD_REQUEST', message: 'That service is not offered here.' };
    }
  }

  const profession = PROFESSIONS[org.profession as ProfessionId] ?? PROFESSIONS.doctor;
  return {
    ok: true,
    value: {
      orgId: org.id,
      orgName: org.name,
      timezone: resource.timezone,
      locationId: resource.locationId,
      resourceId: resource.id,
      resourceName: resource.name,
      resourceMeetingUrl: resource.meetingUrl,
      service,
      eligibleServiceCount: eligible.length,
      slotMin: service?.durationMin ?? profession.slotDuration,
    },
  };
}

function isWithinHorizon(date: string, timezone: string, now: Date): boolean {
  const today = todayInTz(timezone, now);
  return (
    isValidDateStr(date) && date >= today && date <= addDaysToDate(today, BOOKING_HORIZON_DAYS)
  );
}

// Everything that makes a resource unavailable in [start, end): slot-
// occupying bookings and blocked time (its own time off plus location-wide
// closures). `excludeBookingId`: a booking being rescheduled doesn't block
// itself. Every booking path (public, staff, reschedule) goes through here.
async function takenIntervals(
  db: Db,
  b: { locationId: string; resourceId: string },
  window: Interval,
  excludeBookingId?: string,
): Promise<Interval[]> {
  const resourceId = b.resourceId;
  await expireStaleHolds(db, { resourceId });
  const conditions = [
    eq(schema.booking.resourceId, resourceId),
    inArray(schema.booking.status, [...SLOT_BLOCKING_STATUSES]),
    lt(schema.booking.slotStart, window.end),
    gt(schema.booking.slotEnd, window.start),
  ];
  if (excludeBookingId) conditions.push(ne(schema.booking.id, excludeBookingId));
  const rows = await db
    .select({ start: schema.booking.slotStart, end: schema.booking.slotEnd })
    .from(schema.booking)
    .where(and(...conditions));
  return [...rows, ...(await timeOffIntervals(db, b, window))];
}

// Staff can book the slot that is already running (a walk-in at 10:10 takes
// the 10:00 slot); customers only see slots that haven't started.
// `allowPast` (recording a walk-in after the fact) opens every slot since
// the start of today in the location's timezone; the app warns instead.
function staffNow(b: Bookable, allowPast = false): Date {
  // One ms before midnight: generateSlots skips slots that start at `now`.
  if (allowPast)
    return new Date(dayWindowUtc(todayInTz(b.timezone), b.timezone).start.getTime() - 1);
  return new Date(Date.now() - b.slotMin * 60_000);
}

async function orgSlugFor(db: Db, organizationId: string): Promise<string> {
  const [org] = await db
    .select({ slug: schema.organization.slug })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId));
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: 'Workspace not found.' });
  return org.slug;
}

// Staff-side resolution: same cross-checks as the public flow, scoped to the
// caller's own organization.
async function resolveForStaff(
  db: Db,
  organizationId: string,
  input: { locationId: string; resourceId: string; serviceId?: string },
): Promise<Bookable> {
  const resolved = await resolveBookable(db, {
    ...input,
    orgSlug: await orgSlugFor(db, organizationId),
  });
  if (!resolved.ok) throw new TRPCError({ code: resolved.code, message: resolved.message });
  return resolved.value;
}

// The staff-picked start must be on the slot grid (working hours, horizon)
// and free. Returns the matching slot.
async function requireFreeSlot(
  db: Db,
  b: Bookable,
  slotStart: Date,
  excludeBookingId?: string,
  allowPast = false,
): Promise<Slot> {
  const now = staffNow(b, allowPast);
  const date = formatInTz(slotStart, b.timezone, 'yyyy-MM-dd');
  const candidates = isWithinHorizon(date, b.timezone, new Date())
    ? await candidateSlots(db, b, date, now, [])
    : [];
  const slot = candidates.find((s) => s.start === slotStart.toISOString());
  if (!slot) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'That time is outside working hours — pick one of the listed slots.',
    });
  }
  const interval = { start: slotStart, end: new Date(slot.end) };
  const taken = await takenIntervals(db, b, interval, excludeBookingId);
  if (taken.some((t) => overlaps(t, interval))) throw slotTakenError();
  return slot;
}

const slotTakenError = () =>
  new TRPCError({ code: 'CONFLICT', message: 'That slot was just taken — please pick another.' });

// Candidate slots for a date from working hours alone (no availability).
async function candidateSlots(
  db: Db,
  b: Bookable,
  date: string,
  now: Date,
  taken: Interval[],
): Promise<Slot[]> {
  const [hours] = await db
    .select()
    .from(schema.resourceHours)
    .where(
      and(
        eq(schema.resourceHours.resourceId, b.resourceId),
        eq(schema.resourceHours.dayOfWeek, dayOfWeek(date)),
      ),
    );
  if (!hours) return [];
  return generateSlots({
    date,
    timezone: b.timezone,
    openMin: hours.openMin,
    closeMin: hours.closeMin,
    slotMin: b.slotMin,
    taken,
    now,
  });
}

// Moves a confirmed booking to a new (already checked) slot. A new time
// gets a new reminder and a new customer confirmation. Shared by staff
// rescheduling and the customer's manage-booking link.
async function moveConfirmedBooking(
  db: Db,
  bookingId: string,
  resourceId: string,
  slotStart: Date,
  slotEnd: Date,
) {
  let updated: { id: string }[];
  try {
    updated = await db
      .update(schema.booking)
      .set({ slotStart, slotEnd, resourceId, reminderSentAt: null, customerConfirmedAt: null })
      .where(and(eq(schema.booking.id, bookingId), eq(schema.booking.status, 'confirmed')))
      .returning({ id: schema.booking.id });
  } catch (err) {
    if (isConflictError(err)) throw slotTakenError();
    throw err;
  }
  if (updated.length === 0) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'This booking was just updated by someone else — refresh and try again.',
    });
  }
}

// ─── Customer self-service (manage-booking link) ────────────────────────────
// Ported from feat/agent-mcp. The signed token from the confirmation email is
// the only credential; see booking-management.ts.

const managementInput = z.object({
  bookingId: z.string().min(1).max(100),
  token: z.string().max(100),
});

// Paid (or mid-payment) bookings can't be cancelled online: money has to go
// back, and only the business can issue a refund.
const PAID_STATUSES = new Set(['paid', 'partially_refunded', 'pending']);

async function loadManagedBooking(
  ctx: { db: Db; headers: Headers },
  input: z.infer<typeof managementInput>,
) {
  await enforceRateLimit({
    key: `manage:${ipKeyFromHeaders(ctx.headers)}`,
    limit: 20,
    windowSec: 60,
  });
  if (!verifyBookingManagementToken(input.bookingId, input.token)) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'This link is invalid or has expired. Contact the business to change your booking.',
    });
  }
  await expireStaleHolds(ctx.db, { bookingId: input.bookingId });
  const [booking] = await ctx.db
    .select()
    .from(schema.booking)
    .where(eq(schema.booking.id, input.bookingId));
  if (!booking) throw new TRPCError({ code: 'NOT_FOUND', message: 'Booking not found.' });
  return booking;
}

type ManagedBooking = Awaited<ReturnType<typeof loadManagedBooking>>;

// What the customer may do online, and why not when they can't.
function manageability(booking: ManagedBooking, now = Date.now()) {
  const upcoming = booking.slotStart.getTime() > now;
  const active = booking.status === 'confirmed' || booking.status === 'pending_payment';
  const paid = PAID_STATUSES.has(booking.paymentStatus);
  const canReschedule = upcoming && booking.status === 'confirmed';
  const canCancel = upcoming && active && !paid;
  const cannotChangeReason =
    !active || !upcoming
      ? 'This booking can no longer be changed online. Contact the business for help.'
      : paid && !canCancel
        ? 'This booking is paid, so cancelling needs the business: contact them to cancel and arrange your refund.'
        : null;
  return { canReschedule, canCancel, cannotChangeReason };
}

// The booking's own resource/service, resolved the way the public booking
// page does; an archived service shouldn't make the booking immovable.
async function bookableForManaged(db: Db, booking: ManagedBooking): Promise<Bookable> {
  const [org] = await db
    .select({ slug: schema.organization.slug })
    .from(schema.organization)
    .where(eq(schema.organization.id, booking.organizationId));
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: 'Business not found.' });
  const base = {
    orgSlug: org.slug,
    resourceId: booking.resourceId,
    locationId: booking.locationId,
  };
  let resolved = await resolveBookable(db, { ...base, serviceId: booking.serviceId ?? undefined });
  if (!resolved.ok && booking.serviceId) resolved = await resolveBookable(db, base);
  if (!resolved.ok) throw new TRPCError({ code: resolved.code, message: resolved.message });
  return {
    ...resolved.value,
    slotMin: Math.round((booking.slotEnd.getTime() - booking.slotStart.getTime()) / 60_000),
  };
}

const bookingStatus = z.enum(BOOKING_STATUSES);

// How long after recording a desk payment staff can undo it.
const UNDO_MARK_PAID_MS = 15 * 60 * 1000;

export const bookingRouter = router({
  listSlots: publicProcedure
    .input(
      z.object({
        orgSlug: z.string(),
        locationId: z.string(),
        resourceId: z.string(),
        serviceId: z.string().optional(),
        date: dateStr.optional(), // defaults to today in the location's tz
      }),
    )
    .query(async ({ ctx, input }): Promise<{ slots: Slot[]; timezone: string; date: string }> => {
      await enforceRateLimit({
        key: `slots:${ipKeyFromHeaders(ctx.headers)}:${input.orgSlug}`,
        limit: 60,
        windowSec: 60,
      });
      const resolved = await resolveBookable(ctx.db, input);
      if (!resolved.ok) {
        return { slots: [], timezone: 'UTC', date: input.date ?? todayInTz('UTC') };
      }
      const b = resolved.value;
      if (!(await locationBillingAccess(ctx.db, b.orgId, b.locationId)))
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'This location is not accepting new bookings. Please contact the business.',
        });
      const now = new Date();
      const date = input.date ?? todayInTz(b.timezone, now);
      if (!isWithinHorizon(date, b.timezone, now)) {
        return { slots: [], timezone: b.timezone, date };
      }
      const taken = await takenIntervals(ctx.db, b, dayWindowUtc(date, b.timezone));
      return {
        slots: await candidateSlots(ctx.db, b, date, now, taken),
        timezone: b.timezone,
        date,
      };
    }),

  // Which days in a range have at least one free time, for the booking
  // page's date strip ("next available", greyed-out full days). One request
  // per range instead of one listSlots call per day.
  availableDays: publicProcedure
    .input(
      z.object({
        orgSlug: z.string(),
        locationId: z.string(),
        resourceId: z.string(),
        serviceId: z.string().optional(),
        from: dateStr,
        days: z.number().int().min(1).max(42),
      }),
    )
    .query(
      async ({
        ctx,
        input,
      }): Promise<{ timezone: string; days: { date: string; count: number }[] }> => {
        await enforceRateLimit({
          key: `days:${ipKeyFromHeaders(ctx.headers)}:${input.orgSlug}`,
          limit: 30,
          windowSec: 60,
        });
        const resolved = await resolveBookable(ctx.db, input);
        if (!resolved.ok) return { timezone: 'UTC', days: [] };
        const b = resolved.value;
        if (!(await locationBillingAccess(ctx.db, b.orgId, b.locationId))) {
          return { timezone: b.timezone, days: [] };
        }
        const now = new Date();
        const dates = Array.from({ length: input.days }, (_, i) =>
          addDaysToDate(input.from, i),
        ).filter((d) => isWithinHorizon(d, b.timezone, now));
        const first = dates[0];
        const last = dates[dates.length - 1];
        if (!first || !last) return { timezone: b.timezone, days: [] };
        const hours = await ctx.db
          .select()
          .from(schema.resourceHours)
          .where(eq(schema.resourceHours.resourceId, b.resourceId));
        const taken = await takenIntervals(ctx.db, b, {
          start: dayWindowUtc(first, b.timezone).start,
          end: dayWindowUtc(last, b.timezone).end,
        });
        return {
          timezone: b.timezone,
          days: dates.map((date) => {
            const h = hours.find((row) => row.dayOfWeek === dayOfWeek(date));
            const count = h
              ? generateSlots({
                  date,
                  timezone: b.timezone,
                  openMin: h.openMin,
                  closeMin: h.closeMin,
                  slotMin: b.slotMin,
                  taken,
                  now,
                }).length
              : 0;
            return { date, count };
          }),
        };
      },
    ),

  // Which currencies a paid booking is charged online for (a gateway is
  // configured), so the booking page can say "Continue to pay ₹800" before
  // the click. Prices in other currencies are paid at the venue.
  onlinePayment: publicProcedure
    .input(z.object({ currencies: z.array(z.string().min(3).max(3)).max(10) }))
    .query(({ input }): Record<string, boolean> => {
      const out: Record<string, boolean> = {};
      for (const c of input.currencies) out[c.toUpperCase()] = pickProvider(c) !== 'none';
      return out;
    }),

  create: publicProcedure
    .input(
      z
        .object({
          orgSlug: z.string(),
          resourceId: z.string(),
          locationId: z.string(),
          serviceId: z.string().optional(),
          membershipId: z.string().optional(),
          customerName: z.string().trim().min(2).max(120),
          customerEmail: z.email().optional(),
          customerPhone: z.string().max(32).optional(),
          slotStart: z.iso.datetime(),
          // Ignored — the server derives the end from the service duration.
          slotEnd: z.iso.datetime().optional(),
          intake: z.record(z.string(), z.unknown()).optional(),
          // Raw `?source=` / `?utm_source=` from the booking link — sanitized
          // below (junk becomes null rather than failing the booking).
          source: z.string().max(200).optional(),
        })
        .refine(hasCustomerContact, {
          message: 'Add a phone number or email so the business can reach you.',
          path: ['customerPhone'],
        }),
    )
    .mutation(async ({ ctx, input }) => {
      await enforceRateLimit({
        key: `create:${ipKeyFromHeaders(ctx.headers)}:${input.orgSlug}`,
        limit: 5,
        windowSec: 60,
        message: 'Too many booking attempts from your network. Please try again in a minute.',
      });

      const resolved = await resolveBookable(ctx.db, input);
      if (!resolved.ok) throw new TRPCError({ code: resolved.code, message: resolved.message });
      const b = resolved.value;
      if (!(await locationBillingAccess(ctx.db, b.orgId, b.locationId)))
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'This location is not accepting new bookings. Please contact the business.',
        });
      if (b.eligibleServiceCount > 0 && !b.service) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Please choose a service.' });
      }

      // The requested start must be a real slot: inside working hours, on
      // the slot grid, in the future and within the booking horizon.
      const now = new Date();
      const slotStart = new Date(input.slotStart);
      const date = formatInTz(slotStart, b.timezone, 'yyyy-MM-dd');
      const candidates = isWithinHorizon(date, b.timezone, now)
        ? await candidateSlots(ctx.db, b, date, now, [])
        : [];
      const slot = candidates.find((s) => s.start === slotStart.toISOString());
      if (!slot) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'That time is not bookable — please pick one of the listed slots.',
        });
      }
      const slotEnd = new Date(slot.end);
      const slotTakenError = new TRPCError({
        code: 'CONFLICT',
        message: 'That slot was just taken — please pick another.',
      });
      const taken = await takenIntervals(ctx.db, b, { start: slotStart, end: slotEnd });
      if (taken.some((t) => overlaps(t, { start: slotStart, end: slotEnd }))) throw slotTakenError;

      const benefit = input.membershipId
        ? await membershipBenefit(ctx.db, b.orgId, input.membershipId)
        : null;
      if (input.membershipId && !benefit)
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            'This membership has no paid booking cycle. Check your membership page or book without it.',
        });
      if (
        benefit &&
        !contactMatchesMember(benefit.customer, {
          email: input.customerEmail,
          phone: input.customerPhone,
        })
      )
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            'Enter the email or phone number you used for this membership to book with it, or book without the membership.',
        });
      // Plans cover an explicit list of services — never charge silently,
      // tell the member instead. insertCoveredBooking re-checks atomically.
      if (benefit && (!b.service || !benefit.serviceIds.includes(b.service.id)))
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: b.service
            ? `${benefit.plan.name} doesn't include ${b.service.name}. Pick a service your membership covers, or book without the membership.`
            : `${benefit.plan.name} doesn't cover this booking. Book without the membership.`,
        });
      const amountCents = benefit ? 0 : (b.service?.priceCents ?? 0);
      const currency = b.service?.currency ?? null;
      const provider = amountCents > 0 && currency ? pickProvider(currency) : 'none';
      // Price > 0 with no gateway configured = pay at the venue.
      const requiresPayment = provider !== 'none';
      const holdExpiresAt = requiresPayment
        ? new Date(now.getTime() + HOLD_MINUTES * 60_000)
        : null;

      const customerId =
        benefit?.customer.id ??
        (await upsertCustomer(ctx.db, b.orgId, {
          name: input.customerName,
          email: input.customerEmail,
          phone: input.customerPhone,
        }));

      // Online services get a join link: the practitioner's own room if set,
      // else a generated Jitsi room.
      const meetingUrl = resolveMeetingUrl({
        serviceIsOnline: !!b.service?.isOnline,
        resourceMeetingUrl: b.resourceMeetingUrl,
      });

      const id = `bkg_${randomUUID()}`;
      const status: BookingStatus = requiresPayment ? 'pending_payment' : 'confirmed';
      try {
        const values: typeof schema.booking.$inferInsert = {
          id,
          organizationId: b.orgId,
          resourceId: b.resourceId,
          locationId: b.locationId,
          serviceId: b.service?.id,
          customerId,
          customerName: benefit?.customer.name ?? input.customerName,
          customerEmail: benefit?.customer.email ?? input.customerEmail,
          customerPhone: benefit?.customer.phone ?? input.customerPhone,
          slotStart,
          slotEnd,
          intake: input.intake,
          status,
          holdExpiresAt,
          amountCents,
          currency,
          meetingUrl,
          source: sanitizeSource(input.source),
          serviceSnapshot: b.service
            ? {
                name: b.service.name,
                gstRateBps: b.service.gstRateBps,
                gstExempt: b.service.gstExempt,
                sacCode: b.service.sacCode,
              }
            : null,
        };
        // A confirmed booking and its notification rows commit together
        // (one db.batch), so a crash can't lose the confirmation.
        const notices =
          status === 'confirmed' ? outboxInsert(ctx.db, { id, organizationId: b.orgId }) : null;
        if (benefit) {
          await insertCoveredBooking(ctx.db, benefit.cycle.id, values);
          if (notices) await notices;
        } else {
          await atomic(ctx.db, [
            ctx.db.insert(schema.booking).values(values),
            ...(notices ? [notices] : []),
          ]);
        }
      } catch (err) {
        // The DB constraints are the real race guard — a concurrent booking
        // that slipped past the check above lands here.
        if (isConflictError(err)) throw slotTakenError;
        throw err;
      }

      // Customer confirmation + staff push, after the response.
      if (status === 'confirmed')
        await runAfterResponse(ctx, 'outbox', () => deliverOutbox(ctx.db, { bookingIds: [id] }));
      return {
        id,
        referenceCode: referenceCodeFor(id),
        status: status as 'confirmed' | 'pending_payment',
        requiresPayment,
        amountCents,
        currency,
        holdExpiresAt,
        meetingUrl,
      };
    }),

  // Customer-facing status (confirmation pages, mobile polling). The booking
  // id is an unguessable UUID; nothing sensitive beyond what the customer
  // entered is returned.
  // Token-checked booking summary for the manage-booking page.
  manageStatus: publicProcedure.input(managementInput).query(async ({ ctx, input }) => {
    const booking = await loadManagedBooking(ctx, input);
    const [row] = await ctx.db
      .select({
        resourceName: schema.resource.name,
        serviceName: schema.service.name,
        orgName: schema.organization.name,
        timezone: schema.location.timezone,
      })
      .from(schema.booking)
      .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
      .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
      .innerJoin(schema.organization, eq(schema.organization.id, schema.booking.organizationId))
      .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
      .where(eq(schema.booking.id, booking.id));
    if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Booking not found.' });
    return {
      referenceCode: referenceCodeFor(booking.id),
      status: booking.status,
      slotStart: booking.slotStart,
      slotEnd: booking.slotEnd,
      resourceName: row.resourceName,
      serviceName: booking.serviceSnapshot?.name ?? row.serviceName ?? null,
      orgName: row.orgName,
      timezone: row.timezone,
      ...manageability(booking),
    };
  }),

  managementSlots: publicProcedure
    .input(managementInput.extend({ date: dateStr }))
    .query(async ({ ctx, input }) => {
      const booking = await loadManagedBooking(ctx, input);
      if (!manageability(booking).canReschedule) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'This booking can no longer be moved online. Contact the business.',
        });
      }
      const b = await bookableForManaged(ctx.db, booking);
      const now = new Date();
      if (!isWithinHorizon(input.date, b.timezone, now)) return { slots: [], timezone: b.timezone };
      const taken = await takenIntervals(
        ctx.db,
        b,
        dayWindowUtc(input.date, b.timezone),
        booking.id,
      );
      return {
        slots: await candidateSlots(ctx.db, b, input.date, now, taken),
        timezone: b.timezone,
      };
    }),

  cancelPublic: publicProcedure
    .input(managementInput.extend({ reason: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const booking = await loadManagedBooking(ctx, input);
      const can = manageability(booking);
      if (!can.canCancel) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: can.cannotChangeReason ?? 'This booking can’t be cancelled online.',
        });
      }
      await transition(ctx.db, booking, 'cancelled', {
        cancelReason: input.reason || 'Cancelled by the customer',
      });
      await releaseMembershipCredit(ctx.db, booking.id);
      await notifyCancelled(ctx.db, booking.id);
      await notifyStaff(ctx.db, booking.id, 'customer_cancelled');
      return { ok: true as const, status: 'cancelled' as const };
    }),

  reschedulePublic: publicProcedure
    .input(managementInput.extend({ slotStart: z.iso.datetime() }))
    .mutation(async ({ ctx, input }) => {
      const booking = await loadManagedBooking(ctx, input);
      if (!manageability(booking).canReschedule) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'This booking can no longer be moved online. Contact the business.',
        });
      }
      const b = await bookableForManaged(ctx.db, booking);
      const now = new Date();
      const start = new Date(input.slotStart);
      const date = formatInTz(start, b.timezone, 'yyyy-MM-dd');
      const taken = await takenIntervals(ctx.db, b, dayWindowUtc(date, b.timezone), booking.id);
      const slots = isWithinHorizon(date, b.timezone, now)
        ? await candidateSlots(ctx.db, b, date, now, taken)
        : [];
      const slot = slots.find((s) => s.start === start.toISOString());
      if (!slot) {
        throw new TRPCError({ code: 'CONFLICT', message: 'That time isn’t free. Pick another.' });
      }
      await moveConfirmedBooking(ctx.db, booking.id, booking.resourceId, start, new Date(slot.end));
      await notifyConfirmed(ctx.db, booking.id, { rescheduled: true });
      await notifyStaff(ctx.db, booking.id, 'customer_rescheduled');
      return { ok: true as const };
    }),

  publicStatus: publicProcedure
    .input(z.object({ bookingId: z.string() }))
    .query(async ({ ctx, input }) => {
      await enforceRateLimit({
        key: `status:${ipKeyFromHeaders(ctx.headers)}`,
        limit: 60,
        windowSec: 60,
      });
      await expireStaleHolds(ctx.db, { bookingId: input.bookingId });
      const [row] = await ctx.db
        .select({
          booking: schema.booking,
          resourceName: schema.resource.name,
          serviceName: schema.service.name,
          orgName: schema.organization.name,
          orgSlug: schema.organization.slug,
          timezone: schema.location.timezone,
        })
        .from(schema.booking)
        .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
        .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
        .innerJoin(schema.organization, eq(schema.organization.id, schema.booking.organizationId))
        .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
        .where(eq(schema.booking.id, input.bookingId));
      if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Booking not found.' });
      const bk = row.booking;
      return {
        id: bk.id,
        referenceCode: referenceCodeFor(bk.id),
        status: bk.status,
        paymentStatus: bk.paymentStatus,
        slotStart: bk.slotStart,
        slotEnd: bk.slotEnd,
        holdExpiresAt: bk.holdExpiresAt,
        amountCents: bk.amountCents,
        currency: bk.currency,
        resourceName: row.resourceName,
        serviceName: row.serviceName ?? null,
        orgName: row.orgName,
        orgSlug: row.orgSlug,
        timezone: row.timezone,
        meetingUrl: bk.meetingUrl,
      };
    }),

  get: tenantProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const [row] = await ctx.db
      .select({
        booking: schema.booking,
        resourceName: schema.resource.name,
        serviceName: schema.service.name,
        locationName: schema.location.name,
        timezone: schema.location.timezone,
      })
      .from(schema.booking)
      .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
      .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
      .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
      .where(
        and(eq(schema.booking.id, input.id), eq(schema.booking.organizationId, ctx.organizationId)),
      );
    if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Booking not found.' });
    // The booking's invoice, if one was issued (the owner app's detail view).
    const [invoice] = await ctx.db
      .select({
        id: schema.invoice.id,
        number: schema.invoice.number,
        status: schema.invoice.status,
        provider: schema.invoice.provider,
        hostedUrl: schema.invoice.hostedUrl,
      })
      .from(schema.invoice)
      .where(
        and(
          eq(schema.invoice.bookingId, row.booking.id),
          eq(schema.invoice.organizationId, ctx.organizationId),
        ),
      )
      .orderBy(desc(schema.invoice.createdAt))
      .limit(1);
    return {
      ...row.booking,
      resourceName: row.resourceName,
      serviceName: row.serviceName ?? row.booking.serviceSnapshot?.name ?? null,
      locationName: row.locationName,
      timezone: row.timezone,
      invoice: invoice ?? null,
    };
  }),

  // "Today" is a calendar day in the location's timezone, not the server's.
  listToday: tenantProcedure
    .input(z.object({ date: dateStr.optional(), locationId: z.string().optional() }).default({}))
    .query(async ({ ctx, input }) => {
      const locations = await ctx.db
        .select({ id: schema.location.id, timezone: schema.location.timezone })
        .from(schema.location)
        .where(
          and(
            eq(schema.location.organizationId, ctx.organizationId),
            isNull(schema.location.archivedAt),
          ),
        )
        .orderBy(asc(schema.location.createdAt));
      const location = input.locationId
        ? locations.find((l) => l.id === input.locationId)
        : locations[0];
      if (input.locationId && !location) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Location not found.' });
      }
      const timezone = location?.timezone ?? 'UTC';
      const date = input.date ?? todayInTz(timezone);
      const window = dayWindowUtc(date, timezone);

      await expireStaleHolds(ctx.db, { organizationId: ctx.organizationId });
      const conditions = [
        eq(schema.booking.organizationId, ctx.organizationId),
        gte(schema.booking.slotStart, window.start),
        lt(schema.booking.slotStart, window.end),
        notInArray(schema.booking.status, ['cancelled', 'expired']),
      ];
      if (location) conditions.push(eq(schema.booking.locationId, location.id));
      const rows = await ctx.db
        .select({ booking: schema.booking, serviceName: schema.service.name })
        .from(schema.booking)
        .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
        .where(and(...conditions))
        .orderBy(asc(schema.booking.slotStart));
      const bookings = rows.map((r) => ({
        ...r.booking,
        serviceName: r.serviceName ?? r.booking.serviceSnapshot?.name ?? null,
      }));
      return { timezone, date, bookings };
    }),

  list: tenantProcedure
    .input(
      z
        .object({
          from: z.iso.datetime().optional(),
          to: z.iso.datetime().optional(),
          resourceId: z.string().optional(),
          locationId: z.string().optional(),
          status: bookingStatus.optional(),
          // Several statuses at once (e.g. the app's "Cancelled" tab also
          // shows expired holds). Combined with `status` if both are given.
          statuses: z.array(bookingStatus).max(BOOKING_STATUSES.length).optional(),
          paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
          paymentStatuses: z
            .array(z.enum(PAYMENT_STATUSES))
            .max(PAYMENT_STATUSES.length)
            .optional(),
          // Only bookings with a price (e.g. the app's "Payment due" list).
          priced: z.boolean().optional(),
          // Customer name, email or phone (substring, case-insensitive).
          search: z.string().trim().max(100).optional(),
          // `asc` for upcoming lists (soonest first); history defaults to newest first.
          order: z.enum(['asc', 'desc']).default('desc'),
          limit: z.number().int().min(1).max(200).default(50),
          offset: z.number().int().min(0).default(0),
        })
        .default({ limit: 50, offset: 0, order: 'desc' }),
    )
    .query(async ({ ctx, input }) => {
      await expireStaleHolds(ctx.db, { organizationId: ctx.organizationId });
      const conditions = [eq(schema.booking.organizationId, ctx.organizationId)];
      if (input.from) conditions.push(gte(schema.booking.slotStart, new Date(input.from)));
      if (input.to) conditions.push(lt(schema.booking.slotStart, new Date(input.to)));
      if (input.resourceId) conditions.push(eq(schema.booking.resourceId, input.resourceId));
      if (input.locationId) conditions.push(eq(schema.booking.locationId, input.locationId));
      if (input.status) conditions.push(eq(schema.booking.status, input.status));
      if (input.statuses?.length) conditions.push(inArray(schema.booking.status, input.statuses));
      if (input.paymentStatus)
        conditions.push(eq(schema.booking.paymentStatus, input.paymentStatus));
      if (input.paymentStatuses?.length)
        conditions.push(inArray(schema.booking.paymentStatus, input.paymentStatuses));
      if (input.priced) conditions.push(gt(schema.booking.amountCents, 0));
      if (input.search) {
        const like = `%${escapeLike(input.search)}%`;
        const match = or(
          ilike(schema.booking.customerName, like),
          ilike(schema.booking.customerEmail, like),
          ilike(schema.booking.customerPhone, like),
        );
        if (match) conditions.push(match);
      }
      const dir = input.order === 'asc' ? asc : desc;

      // Each row carries its location's timezone so clients render times
      // where the appointment happens, not where the viewer is.
      // Also the service, team member and location names, so lists can say
      // what was booked without a second lookup.
      const rows = await ctx.db
        .select({
          booking: schema.booking,
          timezone: schema.location.timezone,
          locationName: schema.location.name,
          resourceName: schema.resource.name,
          serviceName: schema.service.name,
        })
        .from(schema.booking)
        .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
        .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
        .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
        .where(and(...conditions))
        .orderBy(dir(schema.booking.slotStart), dir(schema.booking.id))
        .limit(input.limit)
        .offset(input.offset);
      return rows.map((r) => ({
        ...r.booking,
        timezone: r.timezone,
        locationName: r.locationName,
        resourceName: r.resourceName,
        serviceName: r.serviceName ?? r.booking.serviceSnapshot?.name ?? null,
      }));
    }),

  // --- Staff-side booking (owner app / dashboard) ----------------------------

  // Free slots for a resource, as staff see them: the slot already running
  // is offered (walk-ins), and `excludeBookingId` frees a booking's own slot
  // while it is being rescheduled.
  listSlotsForStaff: tenantProcedure
    .input(
      z.object({
        locationId: z.string(),
        resourceId: z.string(),
        serviceId: z.string().optional(),
        date: dateStr.optional(),
        excludeBookingId: z.string().optional(),
        // Also offer slots that already started earlier today (walk-ins
        // recorded after the fact).
        allowPast: z.boolean().optional(),
        // Rescheduling keeps the booking's own length even if its service
        // has since been archived or re-timed.
        durationMin: z
          .number()
          .int()
          .min(5)
          .max(24 * 60)
          .optional(),
      }),
    )
    .query(async ({ ctx, input }): Promise<{ slots: Slot[]; timezone: string; date: string }> => {
      const b = await resolveForStaff(ctx.db, ctx.organizationId, input);
      if (input.durationMin) b.slotMin = input.durationMin;
      const date = input.date ?? todayInTz(b.timezone);
      if (!isWithinHorizon(date, b.timezone, new Date())) {
        return { slots: [], timezone: b.timezone, date };
      }
      const taken = await takenIntervals(
        ctx.db,
        b,
        dayWindowUtc(date, b.timezone),
        input.excludeBookingId,
      );
      return {
        slots: await candidateSlots(ctx.db, b, date, staffNow(b, input.allowPast), taken),
        timezone: b.timezone,
        date,
      };
    }),

  // Walk-ins and phone bookings. Confirmed straight away; a priced service
  // is left unpaid to settle at the desk (markPaid) or via a pay link.
  createForStaff: tenantProcedure
    .input(
      z.object({
        locationId: z.string(),
        resourceId: z.string(),
        serviceId: z.string().optional(),
        customerName: z.string().trim().min(2).max(120),
        customerEmail: z.email().optional(),
        customerPhone: z.string().trim().max(32).optional(),
        slotStart: z.iso.datetime(),
        notifyCustomer: z.boolean().default(true),
        // See listSlotsForStaff: a slot earlier today is accepted.
        allowPast: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const b = await resolveForStaff(ctx.db, ctx.organizationId, input);
      if (!(await locationBillingAccess(ctx.db, b.orgId, b.locationId)))
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'This location’s UdyamFlow plan is unpaid. Renew it in Settings → Billing.',
        });
      if (b.eligibleServiceCount > 0 && !b.service) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Please choose a service.' });
      }
      const slotStart = new Date(input.slotStart);
      const slot = await requireFreeSlot(ctx.db, b, slotStart, undefined, input.allowPast);

      const customerId = await upsertCustomer(ctx.db, b.orgId, {
        name: input.customerName,
        email: input.customerEmail,
        phone: input.customerPhone,
      });
      const id = `bkg_${randomUUID()}`;
      try {
        const insert = ctx.db.insert(schema.booking).values({
          id,
          organizationId: b.orgId,
          resourceId: b.resourceId,
          locationId: b.locationId,
          serviceId: b.service?.id,
          customerId,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          customerPhone: input.customerPhone || undefined,
          slotStart,
          slotEnd: new Date(slot.end),
          status: 'confirmed',
          amountCents: b.service?.priceCents ?? 0,
          currency: b.service?.currency ?? null,
          meetingUrl: resolveMeetingUrl({
            serviceIsOnline: !!b.service?.isOnline,
            resourceMeetingUrl: b.resourceMeetingUrl,
          }),
          source: 'staff',
          serviceSnapshot: b.service
            ? {
                name: b.service.name,
                gstRateBps: b.service.gstRateBps,
                gstExempt: b.service.gstExempt,
                sacCode: b.service.sacCode,
              }
            : null,
        });
        // Staff booked it themselves: the customer gets a confirmation (if
        // asked for), staff don't get a push about their own booking.
        await atomic(ctx.db, [
          insert,
          ...(input.notifyCustomer
            ? [outboxInsert(ctx.db, { id, organizationId: b.orgId }, ['booking_confirmed'])]
            : []),
        ]);
      } catch (err) {
        if (isConflictError(err)) throw slotTakenError();
        throw err;
      }
      if (input.notifyCustomer)
        await runAfterResponse(ctx, 'outbox', () => deliverOutbox(ctx.db, { bookingIds: [id] }));
      return { id, referenceCode: referenceCodeFor(id) };
    }),

  // Moves a confirmed booking to another free slot (and optionally another
  // resource at the same location). The length stays the same; the
  // customer is told the new time and gets a fresh reminder.
  reschedule: tenantProcedure
    .input(
      z.object({
        id: z.string(),
        slotStart: z.iso.datetime(),
        resourceId: z.string().optional(),
        notifyCustomer: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const booking = await loadOwned(ctx, input.id);
      if (booking.status !== 'confirmed') {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Only confirmed bookings can be rescheduled.',
        });
      }
      const durationMin = Math.round(
        (booking.slotEnd.getTime() - booking.slotStart.getTime()) / 60_000,
      );
      const target = {
        locationId: booking.locationId,
        resourceId: input.resourceId ?? booking.resourceId,
      };
      // Keep the service check when the service is still offered there;
      // an archived service shouldn't make its bookings immovable.
      let b: Bookable;
      try {
        b = await resolveForStaff(ctx.db, ctx.organizationId, {
          ...target,
          serviceId: booking.serviceId ?? undefined,
        });
      } catch (err) {
        if (!(err instanceof TRPCError) || err.code !== 'BAD_REQUEST') throw err;
        if (input.resourceId && input.resourceId !== booking.resourceId) throw err;
        b = await resolveForStaff(ctx.db, ctx.organizationId, target);
      }
      b.slotMin = durationMin;
      const slotStart = new Date(input.slotStart);
      const slot = await requireFreeSlot(ctx.db, b, slotStart, booking.id);

      await moveConfirmedBooking(ctx.db, booking.id, b.resourceId, slotStart, new Date(slot.end));
      if (input.notifyCustomer) await notifyConfirmed(ctx.db, booking.id, { rescheduled: true });
      return { ok: true as const, slotStart, slotEnd: new Date(slot.end) };
    }),

  // Money taken at the desk (cash, UPI to the shop's QR, card terminal).
  // Recorded with a synthetic payment id so a late online payment for the
  // same booking is detected as a duplicate and refunded automatically.
  markPaid: tenantProcedure
    .input(z.object({ id: z.string(), method: z.enum(OFFLINE_PAYMENT_METHODS) }))
    .mutation(async ({ ctx, input }) => {
      const booking = await loadOwned(ctx, input.id);
      if (!booking.amountCents) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Nothing is due on this booking.',
        });
      }
      if (!['confirmed', 'completed', 'no_show'].includes(booking.status)) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            booking.status === 'pending_payment'
              ? 'The customer is paying online right now — wait for it to finish or cancel the booking.'
              : 'This booking is no longer active.',
        });
      }
      const updated = await ctx.db
        .update(schema.booking)
        .set({
          paymentStatus: 'paid',
          paymentProvider: input.method,
          paymentId: `offline_${booking.id}`,
          paymentAccountId: null,
          paymentVendorId: null,
          paidAt: new Date(),
        })
        .where(
          and(
            eq(schema.booking.id, booking.id),
            inArray(schema.booking.paymentStatus, ['unpaid', 'failed']),
          ),
        )
        .returning({ id: schema.booking.id });
      if (updated.length === 0) {
        throw new TRPCError({
          code: 'CONFLICT',
          message:
            booking.paymentStatus === 'pending'
              ? 'An online payment for this booking is in progress — check again in a minute.'
              : 'This booking is already paid.',
        });
      }
      await syncInvoicePayment(ctx.db, booking.id);
      return { ok: true as const, paymentStatus: 'paid' as const };
    }),

  // Undo for markPaid: a desk payment recorded by mistake, caught right away.
  // Only the synthetic offline payment, only for a short window, and not once
  // the payment has gone into a third-party accounting tool (that needs a
  // correction there, which we can't make cleanly).
  undoMarkPaid: tenantProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const booking = await loadOwned(ctx, input.id);
      const offlineId = `offline_${booking.id}`;
      if (
        booking.paymentStatus !== 'paid' ||
        booking.paymentId !== offlineId ||
        !booking.paidAt ||
        booking.paidAt.getTime() < Date.now() - UNDO_MARK_PAID_MS
      ) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            'This payment can no longer be undone here. Refund it or adjust it in your books.',
        });
      }
      const [inv] = await ctx.db
        .select({ provider: schema.invoice.provider, status: schema.invoice.status })
        .from(schema.invoice)
        .where(eq(schema.invoice.bookingId, booking.id));
      if (inv && inv.provider !== 'udyamflow' && inv.status === 'paid') {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            'This payment is already recorded in your accounting software. Remove it there instead.',
        });
      }
      const reverted = await ctx.db
        .update(schema.booking)
        .set({
          paymentStatus: 'unpaid',
          paymentProvider: null,
          paymentId: null,
          paidAt: null,
        })
        .where(
          and(
            eq(schema.booking.id, booking.id),
            eq(schema.booking.paymentStatus, 'paid'),
            eq(schema.booking.paymentId, offlineId),
          ),
        )
        .returning({ id: schema.booking.id });
      if (reverted.length === 0) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: 'This booking changed. Reload and try again.',
        });
      }
      // Our own invoice marked paid by markPaid goes back to awaiting payment.
      if (inv?.provider === 'udyamflow' && inv.status === 'paid') {
        await ctx.db
          .update(schema.invoice)
          .set({ status: 'open', updatedAt: new Date() })
          .where(and(eq(schema.invoice.bookingId, booking.id), eq(schema.invoice.status, 'paid')));
      }
      return { ok: true as const, paymentStatus: 'unpaid' as const };
    }),

  cancel: tenantProcedure
    .input(
      z.object({
        id: z.string(),
        reason: z.string().max(500).optional(),
        refund: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.refund && ctx.role !== 'owner' && ctx.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Only owners and admins can refund.' });
      }
      const booking = await loadOwned(ctx, input.id);
      assertTransition(booking.status, 'cancelled');

      await transition(ctx.db, booking, 'cancelled', { cancelReason: input.reason ?? null });
      await releaseMembershipCredit(ctx.db, booking.id);
      await notifyCancelled(ctx.db, booking.id);

      // Refund after cancelling: a gateway failure must not leave the slot
      // booked, and the refund can be retried from payment.refund.
      let refundError: string | null = null;
      let refundPending = false;
      if (input.refund) {
        try {
          refundPending = (await refundBooking(ctx.db, booking)).pending;
        } catch (err) {
          refundError = err instanceof Error ? err.message : 'Refund failed.';
          log.error('booking.cancel_refund_failed', { bookingId: booking.id, err });
        }
      }
      return {
        ok: true as const,
        status: 'cancelled' as const,
        refunded: input.refund && !refundError && !refundPending,
        refundPending: input.refund && !refundError && refundPending,
        refundError,
      };
    }),

  markNoShow: tenantProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const booking = await loadOwned(ctx, input.id);
      assertTransition(booking.status, 'no_show');
      await transition(ctx.db, booking, 'no_show');
      return { ok: true as const, status: 'no_show' as const };
    }),

  markComplete: tenantProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const booking = await loadOwned(ctx, input.id);
      assertTransition(booking.status, 'completed');
      await transition(ctx.db, booking, 'completed');
      return { ok: true as const, status: 'completed' as const };
    }),

  // Undo for a mistaken Complete / No-show tap: back to confirmed. Neither
  // mark has side effects (no messages, payments or invoices), so this is
  // safe; cancelled/expired bookings are deliberately not reopenable.
  reopen: tenantProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const booking = await loadOwned(ctx, input.id);
    if (booking.status !== 'completed' && booking.status !== 'no_show') {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Only completed or no-show bookings can be reopened.',
      });
    }
    await transition(ctx.db, booking, 'confirmed');
    return { ok: true as const, status: 'confirmed' as const };
  }),
});

const ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending_payment: ['cancelled'],
  confirmed: ['cancelled', 'completed', 'no_show'],
  cancelled: [],
  completed: [],
  no_show: [],
  expired: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

function assertTransition(from: BookingStatus, to: BookingStatus) {
  if (!canTransition(from, to)) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: `A ${from.replace('_', ' ')} booking can't be marked ${to.replace('_', ' ')}.`,
    });
  }
}

async function loadOwned(ctx: { db: Db; organizationId: string }, id: string) {
  const [booking] = await ctx.db
    .select()
    .from(schema.booking)
    .where(and(eq(schema.booking.id, id), eq(schema.booking.organizationId, ctx.organizationId)));
  if (!booking) throw new TRPCError({ code: 'NOT_FOUND', message: 'Booking not found.' });
  return booking;
}

// Compare-and-set on the status so two staff clicking at once can't both
// apply (e.g. a double cancellation sending two SMS).
async function transition(
  db: Db,
  booking: { id: string; status: BookingStatus },
  to: BookingStatus,
  extra: { cancelReason?: string | null } = {},
) {
  const updated = await db
    .update(schema.booking)
    .set({ status: to, holdExpiresAt: null, ...extra })
    .where(and(eq(schema.booking.id, booking.id), eq(schema.booking.status, booking.status)))
    .returning({ id: schema.booking.id });
  if (updated.length === 0) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'This booking was just updated by someone else — refresh and try again.',
    });
  }
}
