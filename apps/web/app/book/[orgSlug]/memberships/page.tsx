import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MembershipSignup } from '@/components/memberships/membership-signup';
import { loadPublicTenant, NoticeCard, PublicShell } from '@/components/memberships/public-shell';
import { requestLocale } from '@/lib/request-locale';
import { trpcServer } from '@/lib/trpc/server';

// Public membership catalog: plan cards + sign-up form. Joining hands the
// customer to Cashfree to approve automatic payments (UPI, net banking or
// card).

export async function generateMetadata({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}): Promise<Metadata> {
  const { orgSlug } = await params;
  const tenant = await loadPublicTenant(orgSlug);
  return {
    title: tenant ? `Memberships | ${tenant.org.name}` : 'Memberships',
    robots: { index: false },
  };
}

export default async function MembershipsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const tenant = await loadPublicTenant(orgSlug);
  if (!tenant) notFound();
  const { theme, density } = tenant;

  const plans = await (await trpcServer()).membership.publicPlans({ orgSlug });
  const locale = await requestLocale(plans[0]?.currency);

  return (
    <PublicShell theme={theme} density={density} width={plans.length === 0 ? 'sm' : 'lg'}>
      {plans.length === 0 ? (
        <NoticeCard
          title="No memberships right now"
          body={`${theme.name} isn’t offering memberships at the moment.`}
          href={`/book/${orgSlug}`}
          cta="Book a single session"
        />
      ) : (
        <>
          <div className="mb-6 max-w-[640px]">
            <h1 className="text-2xl font-semibold leading-tight text-ink sm:text-3xl">
              Become a member of {theme.name}
            </h1>
            <p className="mt-2 text-base leading-relaxed text-ink-mute">
              Pay automatically each cycle with UPI, net banking or your card, and book your
              sessions without paying each time. Cancel any time.
            </p>
          </div>
          <MembershipSignup orgSlug={orgSlug} plans={plans} locale={locale} />
        </>
      )}
    </PublicShell>
  );
}
