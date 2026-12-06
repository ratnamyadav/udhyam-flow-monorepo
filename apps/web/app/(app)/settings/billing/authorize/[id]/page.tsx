import { buttonVariants, EmptyState, Page } from '@udyamflow/ui';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { CashfreeMandateCheckout } from '@/components/memberships/cashfree-mandate-checkout';
import { trpcServer } from '@/lib/trpc/server';

export default async function BillingAuthorizationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const caller = await trpcServer();
  const authorization = await caller.billing.authorization({ id }).catch(() => null);
  return (
    <Page width="narrow" className="max-w-xl">
      <Link
        href="/settings/billing"
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-mute underline-offset-4 hover:text-ink hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Billing
      </Link>
      {authorization ? (
        <CashfreeMandateCheckout
          {...authorization}
          title="Approve billing"
          description="Approve automatic payments for this location. The first payment is taken when your free trial ends, or straight away if it already has. Cashfree brings you back to Billing when you're done."
        />
      ) : (
        <EmptyState
          title="This approval link has expired"
          body="It may already be approved, or it was replaced by a newer one. Go back to Billing to check and start again if needed."
          action={
            <Link href="/settings/billing" className={buttonVariants()}>
              Go to Billing
            </Link>
          }
        />
      )}
    </Page>
  );
}
