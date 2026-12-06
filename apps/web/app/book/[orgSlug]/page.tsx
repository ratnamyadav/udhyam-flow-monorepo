import { db, schema } from '@udyamflow/db';
import { env } from '@udyamflow/env/next';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import {
  type AvailabilityArgs,
  BookingInterface,
  type InitialDays,
  type InitialSlots,
} from '@/components/booking/booking-interface';
import {
  type BookingLayout,
  defaultHeadline,
  defaultIntro,
  isBookingLayout,
  professionFor,
} from '@/lib/booking-copy';
import { loadPublicTenant } from '@/lib/public-tenant';
import { requestLocale } from '@/lib/request-locale';
import { ymdInZone } from '@/lib/timezones';
import { trpcServer } from '@/lib/trpc/server';

type Params = { params: Promise<{ orgSlug: string }> };

// Everything the public page shows, loaded once per request (shared by
// generateMetadata and the page). Archived rows never appear.
const loadCatalog = cache(async (orgId: string) => {
  const locations = await db
    .select()
    .from(schema.location)
    .where(and(eq(schema.location.organizationId, orgId), isNull(schema.location.archivedAt)))
    .orderBy(schema.location.createdAt);
  const locationIds = new Set(locations.map((l) => l.id));
  const resources = (
    await db
      .select()
      .from(schema.resource)
      .where(and(eq(schema.resource.organizationId, orgId), isNull(schema.resource.archivedAt)))
      .orderBy(schema.resource.createdAt)
  ).filter((r) => locationIds.has(r.locationId));
  const services = await db
    .select()
    .from(schema.service)
    .where(and(eq(schema.service.organizationId, orgId), isNull(schema.service.archivedAt)))
    .orderBy(schema.service.createdAt);
  // Which resources offer each service. Empty = offered by every resource.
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
  const resourceIdsFor = (serviceId: string) =>
    links.filter((l) => l.serviceId === serviceId).map((l) => l.resourceId);
  const bookable = locations.some((l) => resources.some((r) => r.locationId === l.id));
  return { locations, resources, services, resourceIdsFor, bookable };
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { orgSlug } = await params;
  const tenant = await loadPublicTenant(orgSlug);
  if (!tenant) return { title: 'Booking page not found', robots: { index: false } };
  const { org, settings, theme } = tenant;
  const catalog = await loadCatalog(org.id);
  const profession = professionFor(theme.profession);
  const firstLocation = catalog.locations[0];
  const title = settings?.bookingHeadline?.trim() || defaultHeadline(profession);
  const description = (
    settings?.bookingIntro?.trim() ||
    `${defaultIntro(profession)}${firstLocation?.address ? ` ${org.name}, ${firstLocation.address}.` : ''}`
  ).slice(0, 200);
  // Index a page once the business can actually take bookings on it.
  const ready = catalog.bookable && catalog.services.length > 0;
  return {
    metadataBase: new URL(env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com'),
    title: `${title} | ${org.name}`,
    description,
    alternates: { canonical: `/book/${orgSlug}` },
    openGraph: {
      title: `${title} | ${org.name}`,
      description,
      siteName: org.name,
      type: 'website',
      url: `/book/${orgSlug}`,
    },
    ...(settings?.logoUrl ? { icons: { icon: settings.logoUrl } } : {}),
    referrer: 'no-referrer',
    robots: ready ? { index: true, follow: false } : { index: false, follow: false },
  };
}

export default async function BookingPage({
  params,
  searchParams,
}: Params & {
  searchParams: Promise<{
    layout?: string;
    source?: string;
    utm_source?: string;
    membership?: string;
  }>;
}) {
  const { orgSlug } = await params;
  const { layout: layoutParam, source, utm_source, membership } = await searchParams;

  const tenant = await loadPublicTenant(orgSlug);
  if (!tenant) notFound();
  const { org, settings, theme, density } = tenant;
  const { locations, resources, services, resourceIdsFor } = await loadCatalog(org.id);
  const caller = await trpcServer();

  const currencies = [...new Set(services.map((s) => s.currency.toUpperCase()))].slice(0, 10);
  const [online, [membershipPlan], opening, locale] = await Promise.all([
    currencies.length > 0
      ? caller.booking.onlinePayment({ currencies }).catch(() => ({}) as Record<string, boolean>)
      : Promise.resolve({} as Record<string, boolean>),
    // Only advertise memberships when there's something to buy.
    db
      .select({ id: schema.membershipPlan.id })
      .from(schema.membershipPlan)
      .where(
        and(
          eq(schema.membershipPlan.organizationId, org.id),
          eq(schema.membershipPlan.active, true),
        ),
      )
      .limit(1),
    loadOpening(),
    requestLocale(locations[0]?.currency ?? services[0]?.currency),
  ]);

  // The opening selection (first location, its first person and their first
  // service — the same defaults the client picks): free-time counts for the
  // date strip, and the times for the first day that has any, so the page
  // opens on bookable times instead of an empty "today". Failures just leave
  // it to the browser.
  async function loadOpening(): Promise<{ days: InitialDays | null; slots: InitialSlots | null }> {
    const location = locations[0];
    const resource = location && resources.find((r) => r.locationId === location.id);
    if (!location || !resource) return { days: null, slots: null };
    const service = services.find((s) => {
      const ids = resourceIdsFor(s.id);
      return ids.length === 0 || ids.includes(resource.id);
    });
    const base = {
      orgSlug,
      locationId: location.id,
      resourceId: resource.id,
      serviceId: service?.id,
    };
    const today = ymdInZone(new Date(), location.timezone);
    const dayArgs: AvailabilityArgs = { ...base, from: today, days: 42 };
    const days = await caller.booking.availableDays(dayArgs).catch(() => null);
    const first = days?.days.find((d) => d.count > 0)?.date ?? today;
    const slotArgs = { ...base, date: first };
    const slots = await caller.booking.listSlots(slotArgs).catch(() => null);
    return {
      days: days ? { args: dayArgs, data: days } : null,
      slots: slots ? { args: slotArgs, data: slots } : null,
    };
  }

  // ?layout= previews another layout; otherwise the tenant's saved default.
  const layout: BookingLayout = isBookingLayout(layoutParam)
    ? layoutParam
    : isBookingLayout(settings?.bookingLayout)
      ? settings.bookingLayout
      : 'sidebar';

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to booking
      </a>
      <BookingInterface
        orgSlug={orgSlug}
        membershipId={membership}
        theme={theme}
        locale={locale}
        locations={locations.map((l) => ({
          id: l.id,
          name: l.name,
          address: l.address,
          timezone: l.timezone,
          currency: l.currency,
        }))}
        resources={resources.map((r) => ({
          id: r.id,
          name: r.name,
          title: r.title,
          avatar: r.avatar,
          locationId: r.locationId,
        }))}
        services={services.map((s) => ({
          id: s.id,
          name: s.name,
          durationMin: s.durationMin,
          priceCents: s.priceCents,
          currency: s.currency,
          isOnline: s.isOnline,
          payOnline: s.priceCents > 0 && !!online[s.currency.toUpperCase()],
          resourceIds: resourceIdsFor(s.id),
        }))}
        initialSlots={opening.slots}
        initialDays={opening.days}
        layout={layout}
        density={density}
        headline={settings?.bookingHeadline ?? null}
        intro={settings?.bookingIntro ?? null}
        // Attribution (`?source=google` from Google Business Profile etc.).
        // booking.create sanitizes it; we just forward the raw value.
        source={(source ?? utm_source)?.slice(0, 64)}
        membershipsHref={membershipPlan ? `/book/${orgSlug}/memberships` : null}
      />
    </>
  );
}
