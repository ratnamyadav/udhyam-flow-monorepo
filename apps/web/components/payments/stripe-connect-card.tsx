'use client';

import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  FormError,
  Notice,
  QueryError,
  Skeleton,
} from '@udyamflow/ui';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

// Stripe Connect status and onboarding, for card payments in currencies
// other than rupees. Sits next to the Cashfree card on /settings/payments.

const TITLE = 'Stripe';
const SUBTITLE = 'Card payments in US dollars and other currencies.';

export function StripeConnectCard({ platformReady }: { platformReady: boolean }) {
  return (
    <Suspense fallback={<LoadingCard />}>
      <StripeConnectInner platformReady={platformReady} />
    </Suspense>
  );
}

function LoadingCard() {
  return (
    <Card>
      <CardHeader title={TITLE} description={SUBTITLE} />
      <CardBody className="space-y-2" role="status" aria-label="Loading">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </CardBody>
    </Card>
  );
}

function StripeConnectInner({ platformReady }: { platformReady: boolean }) {
  const { isAdmin, platformStaff } = useWorkspace();
  const status = trpc.payment.stripeStatus.useQuery(undefined, { enabled: platformReady });
  const connect = trpc.payment.connectStripe.useMutation({
    onSuccess: (res) => window.location.assign(res.url),
  });
  const returned = useSearchParams().get('stripe');

  if (!platformReady) {
    return (
      <Card>
        <CardHeader title={TITLE} description={SUBTITLE} actions={<Badge>Not available</Badge>} />
        <CardBody>
          <Notice>
            Card payments in other currencies aren't switched on for your workspace yet. Write to
            support and we'll turn them on.
          </Notice>
          {platformStaff ? (
            <p className="mt-2 text-xs text-ink-soft">Staff: the server has no Stripe keys.</p>
          ) : null}
        </CardBody>
      </Card>
    );
  }

  if (status.error) {
    return (
      <Card>
        <CardHeader title={TITLE} description={SUBTITLE} />
        <CardBody>
          <QueryError
            message={errorMessage(status.error)}
            retrying={status.isFetching}
            onRetry={() => void status.refetch()}
          />
        </CardBody>
      </Card>
    );
  }

  if (!status.data) return <LoadingCard />;

  const { accountId, chargesEnabled } = status.data;
  const badge = chargesEnabled ? (
    <Badge tone="success" dot>
      Connected
    </Badge>
  ) : accountId ? (
    <Badge tone="warning" dot>
      Setup not finished
    </Badge>
  ) : (
    <Badge>Not connected</Badge>
  );

  return (
    <Card>
      <CardHeader title={TITLE} description={SUBTITLE} actions={badge} />
      <CardBody className="space-y-3">
        {returned === 'done' ? (
          <Notice tone="success">
            Welcome back. Stripe is checking your details, which can take a few minutes.
          </Notice>
        ) : returned === 'refresh' ? (
          <Notice tone="warning">That Stripe link expired. Continue setup to get a new one.</Notice>
        ) : null}
        <p className="text-sm text-ink-mute">
          {chargesEnabled
            ? 'Card payments go straight to your Stripe account.'
            : accountId
              ? 'Finish setting up with Stripe. Until then, card payments are collected in UdyamFlow’s account.'
              : 'Connect your Stripe account so card payments go straight to you. Until then, they’re collected in UdyamFlow’s account.'}
        </p>
        {platformStaff && accountId ? (
          <p className="break-all text-xs text-ink-soft">Staff: Stripe account {accountId}</p>
        ) : null}
        <FormError>{connect.error ? errorMessage(connect.error) : null}</FormError>
      </CardBody>
      {isAdmin ? (
        <CardFooter className="justify-start">
          <Button
            variant={chargesEnabled ? 'outline' : 'primary'}
            pending={connect.isPending}
            onClick={() => connect.mutate()}
          >
            {chargesEnabled
              ? 'Open Stripe dashboard'
              : accountId
                ? 'Continue Stripe setup'
                : 'Connect Stripe'}
          </Button>
        </CardFooter>
      ) : null}
    </Card>
  );
}
