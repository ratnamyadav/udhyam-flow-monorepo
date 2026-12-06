import { db, schema } from '@udyamflow/db';
import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { TenantShell } from '@/components/public/tenant-shell';
import { loadPublicTenantById } from '@/lib/public-tenant';
import { requestLocale } from '@/lib/request-locale';
import { BookingManagement } from './ui';

// Customer "manage this booking" page, opened from the link in their
// confirmation. The token in the URL is the only thing that allows changes
// (checked by the API); the booking id alone only picks the business's
// branding here. Kept out of search engines and referrer headers.
export const metadata: Metadata = {
  title: 'Manage your booking',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function ManageBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ booking?: string; token?: string }>;
}) {
  const { booking, token } = await searchParams;
  const [row] =
    booking && booking.length <= 100
      ? await db
          .select({
            organizationId: schema.booking.organizationId,
            currency: schema.booking.currency,
          })
          .from(schema.booking)
          .where(eq(schema.booking.id, booking))
      : [];
  const tenant = row ? await loadPublicTenantById(row.organizationId) : null;
  const locale = await requestLocale(row?.currency);
  return (
    <TenantShell theme={tenant?.theme ?? null} density={tenant?.density}>
      <BookingManagement bookingId={booking ?? ''} token={token ?? ''} locale={locale} />
    </TenantShell>
  );
}
