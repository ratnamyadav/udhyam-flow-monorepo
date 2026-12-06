// Payments are routed by the service's currency: rupees through Cashfree,
// everything else through Stripe. Money goes to the business's own account
// once it's connected (Stripe Connect charges enabled, or an active Cashfree
// Easy Split vendor); until then it's collected in the platform account.

import { env } from '@udyamflow/env/next';
import { Card, CardBody, CardHeader, CopyField, Page } from '@udyamflow/ui';
import { CashfreePayoutCard } from '@/components/payments/cashfree-payout-card';
import { StripeConnectCard } from '@/components/payments/stripe-connect-card';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { getSession } from '@/lib/auth-server';

const STRIPE_EVENTS = [
  'checkout.session.completed',
  'checkout.session.expired',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'charge.refunded',
];
// Only needed when a business uses Stripe Invoicing.
const STRIPE_INVOICE_EVENTS = [
  'invoice.paid',
  'invoice.voided',
  'invoice.marked_uncollectible',
  'invoice.finalized',
];

export default async function PaymentsSettingsPage() {
  // Webhook wiring is platform setup that a business owner can't act on:
  // only UdyamFlow staff see it.
  const session = await getSession();
  const platformStaff = (session?.user as { role?: string } | undefined)?.role === 'admin';
  const stripeReady = !!env.STRIPE_SECRET_KEY && !!env.STRIPE_WEBHOOK_SECRET;
  const appUrl = env.NEXT_PUBLIC_APP_URL ?? '';

  return (
    <Page width="narrow">
      <SettingsPageHeader
        href="/settings/payments"
        description="Take payment when people book. Prices in rupees are paid through Cashfree, other currencies through Stripe, and free services skip payment."
        memberNote="connect payment accounts"
      />
      <div className="space-y-4">
        <CashfreePayoutCard />
        <StripeConnectCard platformReady={stripeReady} />
        {platformStaff ? (
          <Card>
            <CardHeader
              title="Webhooks"
              description="Only UdyamFlow staff see this. Set these once in each provider's dashboard."
            />
            <CardBody className="space-y-5 text-sm text-ink-mute">
              <div className="space-y-2">
                <p className="font-medium text-ink">Stripe</p>
                <CopyField label="Stripe webhook" value={`${appUrl}/api/payments/stripe/webhook`} />
                <p>
                  Add it twice: once for events on your account (secret in STRIPE_WEBHOOK_SECRET)
                  and once for events on connected accounts, plus account.updated (secret in
                  STRIPE_CONNECT_WEBHOOK_SECRET).
                </p>
                <p className="break-words">Events: {STRIPE_EVENTS.join(', ')}.</p>
                <p className="break-words">
                  With Stripe Invoicing, also: {STRIPE_INVOICE_EVENTS.join(', ')}.
                </p>
              </div>
              <div className="space-y-2">
                <p className="font-medium text-ink">Cashfree</p>
                <CopyField
                  label="Cashfree webhook"
                  value={`${appUrl}/api/payments/cashfree/webhook`}
                />
                <p>Set it as the payment webhook. Requests are checked with the client secret.</p>
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </Page>
  );
}
