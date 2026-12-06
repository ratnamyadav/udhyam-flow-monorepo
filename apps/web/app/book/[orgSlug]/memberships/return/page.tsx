import {
  cashfreeSubscriptionsFromEnv,
  syncSubscriptionFromCashfree,
} from '@udyamflow/api/memberships';
import { db, schema } from '@udyamflow/db';
import { formatDate, formatMoney } from '@udyamflow/tokens';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { formatCadence } from '@/components/memberships/format';
import { loadPublicTenant, NoticeCard, PublicShell } from '@/components/memberships/public-shell';
import { AutoRefresh } from '@/components/public/auto-refresh';
import { firstName as firstNameOf } from '@/lib/booking-copy';
import { requestLocale } from '@/lib/request-locale';

// Cashfree sends the customer here after they approve automatic payments.
// The webhook usually hasn't landed yet, so while approval is still settling
// we ask Cashfree directly (throttled via synced_at) and the page re-checks
// itself for about a minute, visibly, with a "Check again".

export const metadata = { title: 'Your membership', robots: { index: false } };

const SYNC_THROTTLE_MS = 10_000;

async function loadRow(orgId: string, subId: string) {
  const [found] = await db
    .select({
      sub: schema.membershipSubscription,
      planName: schema.membershipPlan.name,
      amountCents: schema.membershipPlan.amountCents,
      currency: schema.membershipPlan.currency,
      interval: schema.membershipPlan.interval,
      intervalCount: schema.membershipPlan.intervalCount,
      customerName: schema.customer.name,
    })
    .from(schema.membershipSubscription)
    .innerJoin(
      schema.membershipPlan,
      eq(schema.membershipPlan.id, schema.membershipSubscription.planId),
    )
    .innerJoin(schema.customer, eq(schema.customer.id, schema.membershipSubscription.customerId))
    .where(
      and(
        eq(schema.membershipSubscription.id, subId),
        eq(schema.membershipSubscription.organizationId, orgId),
      ),
    );
  return found ?? null;
}

export default async function MembershipReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ sub?: string }>;
}) {
  const { orgSlug } = await params;
  const { sub } = await searchParams;
  const tenant = await loadPublicTenant(orgSlug);
  if (!tenant) notFound();
  const { org, theme, density } = tenant;
  const membershipsHref = `/book/${orgSlug}/memberships`;

  let found = sub ? await loadRow(org.id, sub) : null;
  if (!found) {
    return (
      <PublicShell theme={theme} density={density} width="sm">
        <NoticeCard
          title="Membership not found"
          body="This link doesn’t match a membership sign-up."
          href={membershipsHref}
          cta="See memberships"
        />
      </PublicShell>
    );
  }

  const settling = found.sub.status === 'initialized' || found.sub.status === 'pending_approval';
  const stale = !found.sub.syncedAt || Date.now() - found.sub.syncedAt.getTime() > SYNC_THROTTLE_MS;
  const client = cashfreeSubscriptionsFromEnv();
  if (settling && stale && client) {
    try {
      await syncSubscriptionFromCashfree(db, client, found.sub);
      found = (await loadRow(org.id, found.sub.id)) ?? found;
    } catch (err) {
      console.warn('[memberships] return-page sync failed', err);
    }
  }

  const { sub: row } = found;
  const [loc] = await db
    .select({ timezone: schema.location.timezone })
    .from(schema.location)
    .where(and(eq(schema.location.organizationId, org.id), isNull(schema.location.archivedAt)))
    .orderBy(asc(schema.location.createdAt))
    .limit(1);
  const locale = await requestLocale(found.currency);
  const price = `${formatMoney(found.amountCents, found.currency, { locale })} ${formatCadence(found.interval, found.intervalCount)}`;
  const firstName = firstNameOf(found.customerName);
  const hi = firstName ? `, ${firstName}` : '';
  const stillSettling = row.status === 'initialized' || row.status === 'pending_approval';
  const nextCharge = row.nextChargeAt
    ? formatDate(row.nextChargeAt, loc?.timezone ?? 'Asia/Kolkata', { locale, year: 'always' })
    : null;
  const bookHref = `/book/${orgSlug}`;
  const checking = stillSettling ? (
    <AutoRefresh
      checkingLabel="Checking with your bank…"
      stoppedLabel="Still waiting for your bank. This page updates when you check again."
    />
  ) : null;

  let card: React.ReactNode;
  switch (row.status) {
    case 'active':
      card = (
        <NoticeCard
          title={`You’re a member${hi}.`}
          body={
            <>
              <strong className="text-ink">{found.planName}</strong> is active at {price}.{' '}
              {nextCharge ? `Your next payment is on ${nextCharge}. ` : ''}It’s paid automatically,
              and your bank tells you before each payment. Sessions open up after each successful
              payment. Keep your membership booking link to yourself.
            </>
          }
          href={`${bookHref}?membership=${encodeURIComponent(row.id)}`}
          cta="Book with your membership"
        />
      );
      break;
    case 'pending_approval':
      card = (
        <NoticeCard
          title="Waiting for your bank"
          body={
            <>
              Thanks{hi}. Your bank is confirming automatic payments for{' '}
              <strong className="text-ink">{found.planName}</strong> ({price}). UPI usually confirms
              in minutes; net banking can take 1–2 working days. Your membership starts on its own
              once it’s confirmed.
            </>
          }
          href={bookHref}
          cta="Back to booking"
        >
          {checking}
        </NoticeCard>
      );
      break;
    case 'initialized':
      card = (
        <NoticeCard
          title="Automatic payments not approved yet"
          body="If you closed the approval page before finishing, you can pick up where you left off."
          href={
            row.cashfreeSessionId
              ? `/book/${orgSlug}/memberships/authorize?sub=${encodeURIComponent(row.id)}`
              : undefined
          }
          cta="Approve automatic payments"
        >
          {checking}
        </NoticeCard>
      );
      break;
    case 'paused':
    case 'on_hold':
      card = (
        <NoticeCard
          title={row.status === 'paused' ? 'Membership paused' : 'Membership on hold'}
          body={`Your ${found.planName} membership isn’t taking payments right now. Contact ${theme.name} if that’s unexpected.`}
          href={bookHref}
          cta="Back to booking"
        />
      );
      break;
    default:
      card = (
        <NoticeCard
          title="Membership not active"
          body={
            row.status === 'failed'
              ? 'Sign-up didn’t start with the payment provider. No money was taken. Try again.'
              : `This ${found.planName} membership has ended. No more payments will be taken.`
          }
          href={membershipsHref}
          cta="See memberships"
        />
      );
  }

  return (
    <PublicShell theme={theme} density={density} width="sm">
      {card}
    </PublicShell>
  );
}
