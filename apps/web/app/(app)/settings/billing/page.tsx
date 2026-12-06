'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { formatDate, formatMoney, type StatusTone } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  EmptyState,
  Field,
  FormError,
  Input,
  Notice,
  Page,
  QueryError,
  Skeleton,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

type Status = inferRouterOutputs<AppRouter>['billing']['status'];
type BillingLocation = Status['locations'][number];

// Location subscription statuses, in words.
const SUB_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  initializing: { label: 'Setup not finished', tone: 'warning' },
  pending: { label: 'Waiting for bank approval', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
  past_due: { label: 'Payment failed', tone: 'danger' },
  cancelled: { label: 'Renewal stopped', tone: 'neutral' },
  expired: { label: 'Ended', tone: 'neutral' },
};

const INDIAN_MOBILE = /^(?:\+?91|0)?[6-9]\d{9}$/;

export default function BillingPage() {
  const { isAdmin } = useWorkspace();
  const status = trpc.billing.status.useQuery(undefined, { refetchInterval: 10_000 });
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    setReturned(new URLSearchParams(window.location.search).has('returned'));
  }, []);

  const data = status.data;
  const hasInr = !!data?.locations.some((l) => l.currency === 'INR');
  const tz = data?.locations[0]?.timezone ?? 'Asia/Kolkata';
  const inTrial = data ? new Date(data.trialUntil) > new Date() : false;

  /** The mobile number for an INR subscription, or false when it's invalid. */
  function phoneFor(currency: string): string | undefined | false {
    if (currency !== 'INR') return undefined;
    const v = phone.trim();
    if (v && !INDIAN_MOBILE.test(v.replace(/[\s-]/g, ''))) {
      setPhoneError('Enter a 10-digit Indian mobile number, or leave it empty.');
      phoneRef.current?.focus();
      return false;
    }
    return v || undefined;
  }

  return (
    <Page width="narrow">
      <SettingsPageHeader href="/settings/billing" memberNote="start or stop billing" />
      {status.error ? (
        <QueryError
          message={errorMessage(status.error)}
          retrying={status.isFetching}
          onRetry={() => void status.refetch()}
        />
      ) : !data ? (
        <div className="space-y-4" role="status" aria-label="Loading">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          {[0, 1].map((i) => (
            <Card key={i}>
              <CardBody className="space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-1/2" />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {returned ? (
            <Notice tone="success" title="Approval received">
              It can take a few minutes to show here. If it doesn't, use Check payment status on the
              location.
            </Notice>
          ) : null}

          <div className="space-y-2 text-base text-ink-mute">
            <p>
              {inTrial ? (
                <>
                  Your workspace is free until{' '}
                  <span className="font-medium text-ink">
                    {formatDate(data.trialUntil, tz, { year: 'always' })}
                  </span>
                  .
                </>
              ) : (
                'Your free trial has ended. Each location needs billing to take new bookings.'
              )}{' '}
              After the trial, each location costs {formatMoney(data.prices.INR, 'INR')} a month in
              India or {formatMoney(data.prices.USD, 'USD')} a month elsewhere. Your bookings and
              data stay available either way.
            </p>
            <p className="text-sm">
              Each location is billed on its own. Stopping renewal keeps paid time until the period
              ends. Stop billing before you remove a location.
            </p>
          </div>

          {isAdmin && hasInr ? (
            <Card>
              <CardBody>
                <Field
                  label="Mobile number for automatic payments"
                  optional
                  error={phoneError}
                  hint="An Indian mobile number. Your bank or UPI app may ask you to approve on it."
                  className="max-w-sm"
                >
                  <Input
                    ref={phoneRef}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setPhoneError(null);
                    }}
                  />
                </Field>
              </CardBody>
            </Card>
          ) : null}

          {data.locations.length === 0 ? (
            <Card>
              <EmptyState
                icon={<MapPin />}
                title="No locations yet"
                body="Billing is per location. Add a location to start taking bookings."
                action={
                  isAdmin ? (
                    <Link href="/settings/locations" className={buttonVariants()}>
                      Add a location
                    </Link>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {data.locations.map((location) => (
                <LocationBilling
                  key={location.id}
                  location={location}
                  status={data}
                  inTrial={inTrial}
                  phoneFor={phoneFor}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

function LocationBilling({
  location,
  status,
  inTrial,
  phoneFor,
}: {
  location: BillingLocation;
  status: Status;
  inTrial: boolean;
  phoneFor: (currency: string) => string | undefined | false;
}) {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const subscribe = trpc.billing.subscribe.useMutation({
    onSuccess: (result) => window.location.assign(result.url),
  });
  const cancel = trpc.billing.cancel.useMutation({
    onSuccess: async () => {
      await utils.billing.status.invalidate();
      toast.success('Renewal stopped');
    },
  });
  const refresh = trpc.billing.refresh.useMutation({
    onSuccess: async () => {
      await utils.billing.status.invalidate();
      toast.success('Payment status checked');
    },
  });

  const tz = location.timezone;
  const day = (d: Date | string) => formatDate(d, tz, { year: 'always' });
  const sub = location.subscription;
  const active = !!sub && !['cancelled', 'expired'].includes(sub.status);
  const paid = !!sub?.paidUntil && new Date(sub.paidUntil) > new Date();
  const access = location.access;
  // A live subscription keeps the price and provider it started with; a
  // location currency change applies to the next subscription.
  const nextCurrency = location.currency === 'INR' ? 'INR' : 'USD';
  const currency = active && sub ? sub.currency : nextCurrency;
  const configured = currency === 'INR' ? status.cashfreeConfigured : status.stripeConfigured;
  const price = formatMoney(currency === 'INR' ? status.prices.INR : status.prices.USD, currency);
  const canSubscribe =
    (!active || sub?.status === 'pending' || sub?.status === 'initializing') && !paid;

  const accessBadge =
    access.state === 'trial' ? (
      <Badge tone="info">Free trial</Badge>
    ) : access.state === 'paid' ? (
      active ? (
        <Badge tone="success" dot>
          Paid
        </Badge>
      ) : (
        <Badge>Paid until {day(access.paidUntil)}</Badge>
      )
    ) : access.state === 'grace' ? (
      <Badge tone="danger" dot>
        Payment overdue
      </Badge>
    ) : (
      <Badge tone="danger" dot>
        Bookings paused
      </Badge>
    );

  async function onCancel() {
    if (!sub) return;
    const ok = await confirm({
      title: `Stop renewing ${location.name}?`,
      body: 'Paid time carries on until the period ends. After that, new bookings at this location pause until you start billing again.',
      confirmLabel: 'Stop renewal',
      cancelLabel: 'Keep renewing',
      tone: 'danger',
    });
    if (ok) cancel.mutate({ id: sub.id });
  }

  function onSubscribe() {
    const phone = phoneFor(currency);
    if (phone === false) return;
    subscribe.mutate({ locationId: location.id, phone });
  }

  const subStatus = sub ? (SUB_STATUS[sub.status] ?? null) : null;
  const error = subscribe.error ?? refresh.error ?? cancel.error;

  return (
    <Card>
      <CardHeader
        title={<span className="break-words">{location.name}</span>}
        description={`${price} a month`}
        actions={accessBadge}
      />
      <CardBody className="space-y-3 text-sm text-ink-mute">
        {access.state === 'grace' && access.accessUntil ? (
          <Notice tone="danger" title={`Bookings pause on ${day(access.accessUntil)}`}>
            The last payment didn't go through. Check the payment method with{' '}
            {sub?.provider === 'cashfree' ? 'your bank or UPI app' : 'your card provider'}, then
            check payment status here.
          </Notice>
        ) : access.state === 'none' ? (
          <Notice tone="danger" title="New bookings are paused">
            Start billing for this location to take bookings again.
          </Notice>
        ) : null}
        {subStatus ? (
          <p className="flex flex-wrap items-center gap-2">
            <span>Billing:</span>
            <Badge tone={subStatus.tone}>{subStatus.label}</Badge>
            {sub?.paidUntil ? <span>Paid until {day(sub.paidUntil)}</span> : null}
          </p>
        ) : (
          <p>Billing isn't set up for this location yet.</p>
        )}
        {active && currency !== nextCurrency ? (
          <p>
            This billing stays in {currency === 'INR' ? 'rupees' : 'US dollars'}. The location's new
            currency applies when you start billing again after this period.
          </p>
        ) : null}
        {!configured ? (
          <Notice>
            Billing in {currency === 'INR' ? 'rupees' : 'US dollars'} isn't switched on for your
            workspace yet. Write to support and we'll turn it on.
          </Notice>
        ) : null}
        <FormError>{error ? errorMessage(error) : null}</FormError>
      </CardBody>
      {isAdmin && ((canSubscribe && configured) || (active && sub)) ? (
        <CardFooter className="justify-start">
          {canSubscribe && configured ? (
            <Button pending={subscribe.isPending} onClick={onSubscribe}>
              {sub?.checkoutUrl
                ? 'Continue setup'
                : inTrial
                  ? 'Set up billing for after the trial'
                  : 'Start billing'}
            </Button>
          ) : null}
          {active && sub ? (
            <>
              <Button
                variant="outline"
                pending={refresh.isPending}
                onClick={() => refresh.mutate({ id: sub.id })}
              >
                Check payment status
              </Button>
              <Button variant="danger-ghost" pending={cancel.isPending} onClick={onCancel}>
                Stop renewal
              </Button>
            </>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}
