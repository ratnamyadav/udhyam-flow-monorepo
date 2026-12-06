import 'server-only';
import { db, schema } from '@udyamflow/db';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, max, or, sql } from 'drizzle-orm';
import { BILLING_GRACE_MS, type BillingState, billingState, trialEnd } from './billing';

// Read-only queries for the staff pages that the tRPC admin router doesn't
// cover yet. Callers must run requireStaff() first. Candidates to move into
// packages/api's admin router.

const DAY_MS = 24 * 60 * 60 * 1000;

// Stored timestamps are UTC without a zone, so compare against UTC now.
const NOW_UTC = sql.raw(`(now() at time zone 'utc')`);

// The same rule as billingAccessFor() in @udyamflow/api/billing-rules, in SQL, for counting every
// active location without loading them. No bound parameters, so it can be
// repeated in GROUP BY.
const GRACE = sql.raw(`interval '${BILLING_GRACE_MS / 1000} seconds'`);
const TRIAL_END = sql`(${schema.organization.createdAt} + interval '6 months')`;
const LOCATION_BILLING_STATE = sql<BillingState>`case
  when ${TRIAL_END} > ${NOW_UTC} then 'trial'
  when exists (
    select 1 from ${schema.locationSubscription} s
    where s.location_id = ${schema.location.id} and s.paid_until > ${NOW_UTC}
  ) then 'paid'
  when exists (
    select 1 from ${schema.locationSubscription} s
    where s.location_id = ${schema.location.id}
      and s.status in ('active', 'past_due')
      and greatest(coalesce(s.paid_until, '-infinity'::timestamp), ${TRIAL_END}) + ${GRACE} > ${NOW_UTC}
  ) then 'grace'
  else 'none'
end`;

export async function platformNumbers() {
  const week = new Date(Date.now() - 7 * DAY_MS);
  const month = new Date(Date.now() - 30 * DAY_MS);
  const [[orgs], [users], locations, [bookingsWeek], [bookingsMonth]] = await Promise.all([
    db.select({ n: count() }).from(schema.organization),
    db.select({ n: count() }).from(schema.user),
    db
      .select({ state: LOCATION_BILLING_STATE, n: count() })
      .from(schema.location)
      .innerJoin(schema.organization, eq(schema.organization.id, schema.location.organizationId))
      .where(isNull(schema.location.archivedAt))
      .groupBy(LOCATION_BILLING_STATE),
    db.select({ n: count() }).from(schema.booking).where(gte(schema.booking.createdAt, week)),
    db.select({ n: count() }).from(schema.booking).where(gte(schema.booking.createdAt, month)),
  ]);
  const byState: Record<BillingState, number> = { trial: 0, paid: 0, grace: 0, none: 0 };
  for (const row of locations) byState[row.state] = Number(row.n);
  return {
    organizations: Number(orgs?.n ?? 0),
    users: Number(users?.n ?? 0),
    activeLocations: byState.trial + byState.paid + byState.grace + byState.none,
    locationsByState: byState,
    bookingsThisWeek: Number(bookingsWeek?.n ?? 0),
    bookingsThisMonth: Number(bookingsMonth?.n ?? 0),
  };
}

export async function organizationDetail(id: string) {
  const [org] = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      createdAt: schema.organization.createdAt,
      profession: schema.tenantSettings.profession,
      invoiceProvider: schema.tenantSettings.invoiceProvider,
      autoInvoice: schema.tenantSettings.autoInvoice,
      gstRegistered: schema.tenantSettings.gstRegistered,
      gstin: schema.tenantSettings.gstin,
      gstTurnoverLimitCents: schema.tenantSettings.gstTurnoverLimitCents,
      onboardingStep: schema.tenantSettings.onboardingStep,
      stripeConnected: sql<boolean>`${schema.tenantSettings.stripeAccountId} is not null`,
      stripeChargesEnabled: schema.tenantSettings.stripeChargesEnabled,
      // Only whether the tenant's own keys exist; never the keys.
      cashfreeOwnKeys: sql<boolean>`(${schema.tenantSettings.cashfreeMerchantId} is not null and ${schema.tenantSettings.cashfreeApiKey} is not null)`,
      cashfreeVendorStatus: schema.tenantSettings.cashfreeVendorStatus,
    })
    .from(schema.organization)
    .leftJoin(
      schema.tenantSettings,
      eq(schema.tenantSettings.organizationId, schema.organization.id),
    )
    .where(eq(schema.organization.id, id));
  if (!org) return null;

  const since = new Date(Date.now() - 30 * DAY_MS);
  const [members, locations, subscriptions, [bookings30d], [customers], integrations] =
    await Promise.all([
      db
        .select({
          userId: schema.member.userId,
          role: schema.member.role,
          joinedAt: schema.member.createdAt,
          name: schema.user.name,
          email: schema.user.email,
        })
        .from(schema.member)
        .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
        .where(eq(schema.member.organizationId, id))
        .orderBy(asc(schema.member.createdAt)),
      db
        .select({
          id: schema.location.id,
          name: schema.location.name,
          timezone: schema.location.timezone,
          currency: schema.location.currency,
          archivedAt: schema.location.archivedAt,
          createdAt: schema.location.createdAt,
        })
        .from(schema.location)
        .where(eq(schema.location.organizationId, id))
        .orderBy(asc(schema.location.createdAt)),
      db
        .select({
          locationId: schema.locationSubscription.locationId,
          status: schema.locationSubscription.status,
          paidUntil: schema.locationSubscription.paidUntil,
          provider: schema.locationSubscription.provider,
          createdAt: schema.locationSubscription.createdAt,
        })
        .from(schema.locationSubscription)
        .where(eq(schema.locationSubscription.organizationId, id))
        .orderBy(desc(schema.locationSubscription.createdAt)),
      db
        .select({ n: count() })
        .from(schema.booking)
        .where(and(eq(schema.booking.organizationId, id), gte(schema.booking.createdAt, since))),
      db.select({ n: count() }).from(schema.customer).where(eq(schema.customer.organizationId, id)),
      db
        .select({ provider: schema.integrationConnection.provider })
        .from(schema.integrationConnection)
        .where(eq(schema.integrationConnection.organizationId, id)),
    ]);

  const trialUntil = trialEnd(org.createdAt);
  return {
    ...org,
    trialUntil,
    members,
    locations: locations.map((l) => {
      const own = subscriptions.filter((s) => s.locationId === l.id);
      return {
        ...l,
        latestSubscription: own[0] ?? null,
        billing: billingState(trialUntil, own),
      };
    }),
    bookings30d: Number(bookings30d?.n ?? 0),
    customers: Number(customers?.n ?? 0),
    connectedIntegrations: integrations.map((i) => i.provider),
  };
}

export async function userDetail(id: string) {
  const [user] = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.user.role,
      emailVerified: schema.user.emailVerified,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, id));
  if (!user) return null;

  const [memberships, [sessions]] = await Promise.all([
    db
      .select({
        organizationId: schema.organization.id,
        name: schema.organization.name,
        slug: schema.organization.slug,
        role: schema.member.role,
        joinedAt: schema.member.createdAt,
      })
      .from(schema.member)
      .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
      .where(eq(schema.member.userId, id))
      .orderBy(asc(schema.member.createdAt)),
    db
      .select({
        lastActive: max(schema.session.updatedAt),
        open: sql<number>`count(*) filter (where ${schema.session.expiresAt} > ${NOW_UTC})`,
      })
      .from(schema.session)
      .where(eq(schema.session.userId, id)),
  ]);

  return {
    ...user,
    memberships,
    lastActive: sessions?.lastActive ?? null,
    openSessions: Number(sessions?.open ?? 0),
  };
}

// GST page: one page of stores (alphabetical, optional search), plus the
// ids of every store with turnover, for the "needs attention" view.
export async function gstStorePage(opts: {
  query?: string;
  ids?: string[];
  limit: number;
  offset: number;
}) {
  const like = opts.query ? `%${opts.query}%` : null;
  return db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      registered: schema.tenantSettings.gstRegistered,
      gstin: schema.tenantSettings.gstin,
      stateCode: schema.tenantSettings.gstStateCode,
      storeCents: schema.tenantSettings.gstTurnoverLimitCents,
    })
    .from(schema.organization)
    .leftJoin(
      schema.tenantSettings,
      eq(schema.tenantSettings.organizationId, schema.organization.id),
    )
    .where(
      and(
        like
          ? or(ilike(schema.organization.name, like), ilike(schema.organization.slug, like))
          : undefined,
        opts.ids ? inArray(schema.organization.id, opts.ids) : undefined,
      ),
    )
    .orderBy(asc(schema.organization.name), asc(schema.organization.id))
    .limit(opts.limit)
    .offset(opts.offset);
}
