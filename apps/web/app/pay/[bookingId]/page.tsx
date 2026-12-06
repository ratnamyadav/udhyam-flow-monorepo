import { db, schema } from '@udyamflow/db';
import { formatDate, formatMoney, formatTime, formatZone } from '@udyamflow/tokens';
import { buttonVariants } from '@udyamflow/ui';
import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { OutcomeCard } from '@/components/public/outcome-card';
import { TenantShell } from '@/components/public/tenant-shell';
import { loadPublicTenantById } from '@/lib/public-tenant';
import { requestLocale } from '@/lib/request-locale';
import { PayRedirect } from './pay-redirect';

// Pay link from the WhatsApp/SMS reminder (`/pay/<bookingId>`), usually
// opened on a phone. The booking id is the unguessable capability, same as
// payment.createCheckout. Checkout starts client-side rather than during the
// GET: WhatsApp's link-preview crawler fetches every URL it sees, and a
// crawler shouldn't open gateway orders.

export const metadata: Metadata = {
  title: 'Pay for your booking',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function PayPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;

  const [row] = await db
    .select({
      booking: schema.booking,
      timezone: schema.location.timezone,
      locationCurrency: schema.location.currency,
      resourceName: schema.resource.name,
      service: schema.service,
    })
    .from(schema.booking)
    .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
    .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
    .leftJoin(schema.service, eq(schema.service.id, schema.booking.serviceId))
    .where(eq(schema.booking.id, bookingId));

  if (!row) {
    return (
      <TenantShell theme={null}>
        <OutcomeCard title="Payment link not found">
          This link doesn’t match a booking. Check the link in your message, or contact the
          business.
        </OutcomeCard>
      </TenantShell>
    );
  }

  const { booking, service } = row;
  const tenant = await loadPublicTenantById(booking.organizationId);
  const theme = tenant?.theme ?? null;
  const bookHref = theme ? `/book/${theme.slug}` : '/';
  const again = (
    <a href={bookHref} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
      Book again
    </a>
  );
  const shell = (children: React.ReactNode) => (
    <TenantShell theme={theme} density={tenant?.density}>
      {children}
    </TenantShell>
  );

  if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'partially_refunded') {
    return shell(
      <OutcomeCard title="Already paid">
        We’ve received payment for this booking. There’s nothing more to do.
      </OutcomeCard>,
    );
  }
  if (booking.status === 'expired') {
    return shell(
      <OutcomeCard title="This time was released" action={again}>
        Payment didn’t finish in time, so the slot went back on the booking page. Book again to pick
        a time.
      </OutcomeCard>,
    );
  }
  if (booking.status === 'cancelled' || booking.paymentStatus === 'refunded') {
    return shell(
      <OutcomeCard title="This booking was cancelled" action={again}>
        There’s nothing to pay for this booking.
      </OutcomeCard>,
    );
  }

  // Price snapshot taken at booking time; older bookings use the service's.
  const amountCents = booking.amountCents ?? service?.priceCents ?? 0;
  const currency = booking.currency ?? service?.currency ?? row.locationCurrency;
  if (amountCents === 0) {
    return shell(
      <OutcomeCard title="Nothing to pay">
        This booking is free. Just arrive at your booking time.
      </OutcomeCard>,
    );
  }

  const locale = await requestLocale(currency);
  const price = formatMoney(amountCents, currency, { locale });
  const when = `${formatDate(booking.slotStart, row.timezone, { locale })}, ${formatTime(booking.slotStart, row.timezone, { locale })}`;

  return shell(
    <section className="rounded-[var(--radius-container)] border border-border bg-surface p-5 sm:p-6">
      <h1 className="text-2xl font-semibold leading-tight text-ink tabular-nums">Pay {price}</h1>
      <dl className="mt-4 grid gap-2 text-sm">
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
          <dt className="text-ink-mute">For</dt>
          <dd className="text-ink">
            {[service?.name ?? booking.serviceSnapshot?.name, row.resourceName]
              .filter(Boolean)
              .join(' with ')}
          </dd>
        </div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
          <dt className="text-ink-mute">When</dt>
          <dd className="text-ink tabular-nums">
            {when}{' '}
            <span className="text-ink-mute">
              ({formatZone(row.timezone, booking.slotStart, { locale })})
            </span>
          </dd>
        </div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
          <dt className="text-ink-mute">Reference</dt>
          <dd className="font-display font-semibold text-ink tabular-nums">
            {booking.id.slice(-6).toUpperCase()}
          </dd>
        </div>
      </dl>
      <PayRedirect
        bookingId={booking.id}
        label={`Continue to pay ${price}`}
        holdExpiresAt={
          booking.status === 'pending_payment'
            ? (booking.holdExpiresAt?.toISOString() ?? null)
            : null
        }
      />
    </section>,
  );
}
