import { type Db, schema } from '@udyamflow/db';
import {
  and,
  asc,
  count,
  countDistinct,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import {
  addDaysToDate,
  startOfMonthDate,
  startOfWeekDate,
  todayInTz,
  wallTimeToUtc,
} from '../lib/time';
import { router, tenantProcedure } from '../trpc';

// Dashboard report queries. These run on the request path so they need to
// be cheap — each aggregates in SQL (count / sum / group by) over the
// (organization_id, slot_start) index and returns a handful of numbers, and
// the dashboard hits them in parallel.
//
// Week/month boundaries are calendar dates in the tenant's timezone (its
// first location's), not the server's.

async function tenantTimezone(db: Db, organizationId: string): Promise<string> {
  const [loc] = await db
    .select({ timezone: schema.location.timezone })
    .from(schema.location)
    .where(
      and(eq(schema.location.organizationId, organizationId), isNull(schema.location.archivedAt)),
    )
    .orderBy(asc(schema.location.createdAt))
    .limit(1);
  return loc?.timezone ?? 'UTC';
}

const NOT_HAPPENING = ['cancelled', 'expired'] as const;

export const reportRouter = router({
  // This week vs. last week — used for the trend pill on the dashboard.
  weekly: tenantProcedure.query(async ({ ctx }) => {
    const tz = await tenantTimezone(ctx.db, ctx.organizationId);
    const weekStartDate = startOfWeekDate(todayInTz(tz));
    const weekStart = wallTimeToUtc(weekStartDate, 0, tz);
    const nextWeekStart = wallTimeToUtc(addDaysToDate(weekStartDate, 7), 0, tz);
    const lastWeekStart = wallTimeToUtc(addDaysToDate(weekStartDate, -7), 0, tz);

    const [row] = await ctx.db
      .select({
        thisWeek:
          sql<number>`count(*) filter (where ${gte(schema.booking.slotStart, weekStart)})`.mapWith(
            Number,
          ),
        total: count(),
      })
      .from(schema.booking)
      .where(
        and(
          eq(schema.booking.organizationId, ctx.organizationId),
          notInArray(schema.booking.status, [...NOT_HAPPENING]),
          gte(schema.booking.slotStart, lastWeekStart),
          lt(schema.booking.slotStart, nextWeekStart),
        ),
      );
    const thisWeek = row?.thisWeek ?? 0;
    return { thisWeek, lastWeek: (row?.total ?? 0) - thisWeek };
  }),

  // Revenue month-to-date, grouped by currency: what customers actually
  // paid (the price snapshot on the booking) minus refunds, bucketed by when
  // the payment landed. Legacy rows without a snapshot fall back to the
  // service's price and currency.
  revenueMtd: tenantProcedure.query(async ({ ctx }) => {
    const tz = await tenantTimezone(ctx.db, ctx.organizationId);
    const monthStart = wallTimeToUtc(startOfMonthDate(todayInTz(tz)), 0, tz);

    const amount = sql`coalesce(${schema.booking.amountCents}, ${schema.service.priceCents})`;
    const currency = sql<string>`coalesce(${schema.booking.currency}, ${schema.service.currency})`;
    const rows = await ctx.db
      .select({
        currency,
        cents: sql<number>`sum(${amount} - ${schema.booking.refundedCents})`.mapWith(Number),
      })
      .from(schema.booking)
      .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
      .where(
        and(
          eq(schema.booking.organizationId, ctx.organizationId),
          inArray(schema.booking.paymentStatus, ['paid', 'partially_refunded', 'refunded']),
          or(
            gte(schema.booking.paidAt, monthStart),
            // Bookings paid before paid_at existed.
            and(isNull(schema.booking.paidAt), gte(schema.booking.slotStart, monthStart)),
          ),
          sql`${amount} IS NOT NULL`,
          sql`${currency} IS NOT NULL`,
        ),
      )
      .groupBy(currency)
      .orderBy(currency);
    return rows.map((r) => ({ currency: r.currency, cents: r.cents }));
  }),

  // Utilization over the past 7 days: % of resource-hour slots that were
  // booked. Approximates working hours from resource_hours.
  utilization7d: tenantProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Available minutes = sum of (close - open) across each active
    // resource's week.
    const [capacity] = await ctx.db
      .select({
        resources: countDistinct(schema.resource.id),
        minutes:
          sql<number>`coalesce(sum(${schema.resourceHours.closeMin} - ${schema.resourceHours.openMin}), 0)`.mapWith(
            Number,
          ),
      })
      .from(schema.resource)
      .leftJoin(schema.resourceHours, eq(schema.resourceHours.resourceId, schema.resource.id))
      .where(
        and(
          eq(schema.resource.organizationId, ctx.organizationId),
          isNull(schema.resource.archivedAt),
        ),
      );
    if (!capacity?.resources) return { booked: 0, available: 0 };

    const [booked] = await ctx.db
      .select({
        minutes:
          sql<number>`coalesce(sum(greatest(0, extract(epoch from (${schema.booking.slotEnd} - ${schema.booking.slotStart})) / 60)), 0)`.mapWith(
            Number,
          ),
      })
      .from(schema.booking)
      .where(
        and(
          eq(schema.booking.organizationId, ctx.organizationId),
          notInArray(schema.booking.status, [...NOT_HAPPENING]),
          gte(schema.booking.slotStart, weekAgo),
          lt(schema.booking.slotStart, now),
        ),
      );
    return { booked: booked?.minutes ?? 0, available: capacity.minutes };
  }),
});
