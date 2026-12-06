// Memberships: recurring plans paid by automatic payments through Cashfree
// Subscriptions (UPI Autopay, eNACH or card). A server wrapper so "switched
// on" reflects the deployed configuration, like the payments page.

import { db, schema } from '@udyamflow/db';
import { env } from '@udyamflow/env/next';
import { eq } from 'drizzle-orm';
import { MembershipsSettings } from '@/components/memberships/memberships-settings';
import { getActiveOrgId } from '@/lib/auth-server';

export default async function MembershipsSettingsPage() {
  const paymentsReady = !!env.CASHFREE_CLIENT_ID && !!env.CASHFREE_CLIENT_SECRET;

  const orgId = await getActiveOrgId();
  const [org] = orgId
    ? await db
        .select({ slug: schema.organization.slug })
        .from(schema.organization)
        .where(eq(schema.organization.id, orgId))
    : [];

  return (
    <MembershipsSettings
      paymentsReady={paymentsReady}
      webhookUrl={`${env.NEXT_PUBLIC_APP_URL}/api/payments/cashfree/subscriptions/webhook`}
      publicUrl={org ? `${env.NEXT_PUBLIC_APP_URL}/book/${org.slug}/memberships` : null}
    />
  );
}
