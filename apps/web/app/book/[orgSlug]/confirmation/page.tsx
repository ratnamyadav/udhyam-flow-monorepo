import { db, schema } from '@udyamflow/db';
import { buttonVariants } from '@udyamflow/ui';
import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfirmationView } from '@/components/booking/confirmation-view';
import { OutcomeCard } from '@/components/public/outcome-card';
import { TenantShell } from '@/components/public/tenant-shell';
import { firstName, professionFor, wordingFor } from '@/lib/booking-copy';
import { loadPublicTenant } from '@/lib/public-tenant';
import { requestLocale } from '@/lib/request-locale';

// One confirmation screen for every booking, at a URL: free bookings land
// here straight from the booking page, paid ones when the gateway sends the
// customer back. A paid booking stays `pending_payment` until the webhook
// confirms it; ConfirmationView polls for that.

export const metadata: Metadata = {
  title: 'Your booking',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function BookingConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ booking?: string; status?: string }>;
}) {
  const { orgSlug } = await params;
  const { booking: bookingId, status } = await searchParams;
  const tenant = await loadPublicTenant(orgSlug);
  if (!tenant) notFound();
  const { org, theme, density } = tenant;
  const bookHref = `/book/${orgSlug}`;
  const back = (label: string) => (
    <a href={bookHref} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
      {label}
    </a>
  );

  const [row] = bookingId
    ? await db
        .select({
          booking: schema.booking,
          resourceName: schema.resource.name,
          locationName: schema.location.name,
          address: schema.location.address,
          timezone: schema.location.timezone,
          currency: schema.location.currency,
          serviceName: schema.service.name,
        })
        .from(schema.booking)
        .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
        .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
        .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
        .where(eq(schema.booking.id, bookingId))
    : [];

  if (!row || row.booking.organizationId !== org.id) {
    return (
      <TenantShell theme={theme} density={density}>
        <OutcomeCard
          title={bookingId ? 'Booking not found' : 'Nothing to confirm'}
          action={back('Book a time')}
        >
          {bookingId
            ? 'The link doesn’t match a booking with this business. Check the link in your message, or book again.'
            : 'This link is missing its booking reference.'}
        </OutcomeCard>
      </TenantShell>
    );
  }

  const b = row.booking;
  const profession = professionFor(theme.profession);
  const locale = await requestLocale(b.currency ?? row.currency);
  return (
    <TenantShell theme={theme} density={density}>
      <ConfirmationView
        initial={{
          bookingId: b.id,
          orgSlug,
          businessName: org.name,
          referenceCode: b.id.slice(-6).toUpperCase(),
          status: b.status,
          paymentStatus: b.paymentStatus,
          holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
          slotStart: b.slotStart.toISOString(),
          slotEnd: b.slotEnd.toISOString(),
          timezone: row.timezone,
          serviceName: b.serviceSnapshot?.name ?? row.serviceName ?? null,
          resourceName: row.resourceName,
          resourceLabel: profession.resourceLabel,
          resourceIsPlace: wordingFor(profession).place,
          locationName: row.locationName,
          address: row.address,
          amountCents: b.amountCents,
          currency: b.currency,
          firstName: firstName(b.customerName),
          meetingUrl: b.meetingUrl,
          gatewayCancelled: status === 'cancelled',
          locale,
        }}
      />
    </TenantShell>
  );
}
