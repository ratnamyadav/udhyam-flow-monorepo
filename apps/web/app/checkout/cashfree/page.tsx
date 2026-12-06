import { db, schema } from '@udyamflow/db';
import { env } from '@udyamflow/env/next';
import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CashfreePaymentCheckout } from '@/components/payments/cashfree-payment-checkout';
import { TenantShell } from '@/components/public/tenant-shell';
import { loadPublicTenantById } from '@/lib/public-tenant';

export const metadata: Metadata = {
  title: 'Complete payment',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Opens Cashfree's checkout for a payment session. The session id alone
// doesn't say which business it's for, so the page is neutral unless the
// URL also carries `?booking=` (then it wears that business's theme).
export default async function CashfreeCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; booking?: string }>;
}) {
  const { session, booking } = await searchParams;
  if (!session || session.length > 500 || !/^[A-Za-z0-9_-]+$/.test(session)) notFound();
  const [row] =
    booking && booking.length <= 100
      ? await db
          .select({ organizationId: schema.booking.organizationId })
          .from(schema.booking)
          .where(eq(schema.booking.id, booking))
      : [];
  const tenant = row ? await loadPublicTenantById(row.organizationId) : null;
  return (
    <TenantShell theme={tenant?.theme ?? null} density={tenant?.density}>
      <CashfreePaymentCheckout
        sessionId={session}
        mode={env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox'}
      />
    </TenantShell>
  );
}
