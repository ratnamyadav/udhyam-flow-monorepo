'use client';

import { formatDate, formatMoney, formatTime, formatZone } from '@udyamflow/tokens';
import { Badge, Button, buttonVariants, cn, Spinner } from '@udyamflow/ui';
import { CalendarPlus, MapPin, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type CalendarEvent, downloadIcs, googleCalendarUrl } from '@/lib/calendar';
import { mapUrl } from '@/lib/map-url';
import { trpc } from '@/lib/trpc/react';
import { HoldCountdown, useRemaining } from '../public/countdown';
import { OutcomeCard } from '../public/outcome-card';
import { takeJustBooked } from './booking-draft';

export type ConfirmationData = {
  bookingId: string;
  orgSlug: string;
  businessName: string;
  referenceCode: string;
  status: string;
  paymentStatus: string;
  holdExpiresAt: string | null;
  slotStart: string;
  slotEnd: string;
  timezone: string;
  serviceName: string | null;
  resourceName: string;
  /** The profession's word for the resource: "Doctor", "Court". */
  resourceLabel: string;
  /** The bookable is a place (a court), so "Where", not "With". */
  resourceIsPlace: boolean;
  locationName: string | null;
  address: string | null;
  amountCents: number | null;
  currency: string | null;
  firstName: string;
  meetingUrl: string | null;
  /** `?status=cancelled` from the gateway: the customer backed out. */
  gatewayCancelled: boolean;
  locale: string;
};

// Poll for the payment webhook every 3s for about two minutes.
const POLL_MS = 3000;
const MAX_POLLS = 40;

/**
 * One confirmation screen for paid and free bookings at
 * /book/[slug]/confirmation?booking=…. While a paid booking waits for the
 * bank it says so, checks on its own (and on request), and counts down the
 * hold. Once confirmed, the ticket — with the one orchestrated motion of the
 * identity: the chosen slot settling into it.
 */
export function ConfirmationView({ initial }: { initial: ConfirmationData }) {
  const [polls, setPolls] = useState(0);
  const pendingAtLoad = initial.status === 'pending_payment';
  const status = trpc.booking.publicStatus.useQuery(
    { bookingId: initial.bookingId },
    {
      enabled: pendingAtLoad,
      retry: false,
      refetchInterval: (q) =>
        q.state.data && q.state.data.status !== 'pending_payment'
          ? false
          : polls < MAX_POLLS
            ? POLL_MS
            : false,
    },
  );
  useEffect(() => {
    if (status.dataUpdatedAt) setPolls((n) => n + 1);
  }, [status.dataUpdatedAt]);

  const live = status.data;
  const data: ConfirmationData = live
    ? {
        ...initial,
        status: live.status,
        paymentStatus: live.paymentStatus,
        holdExpiresAt: live.holdExpiresAt ? new Date(live.holdExpiresAt).toISOString() : null,
        meetingUrl: live.meetingUrl ?? initial.meetingUrl,
        amountCents: live.amountCents ?? initial.amountCents,
        currency: live.currency ?? initial.currency,
      }
    : initial;

  // Settle motion: right after booking (flag set by the booking page), or
  // when this page watches a payment turn into a confirmation.
  const [settle, setSettle] = useState(false);
  const wasPending = useRef(pendingAtLoad);
  const confirmed = data.status === 'confirmed' || data.status === 'completed';
  useEffect(() => {
    if (!confirmed) return;
    if (takeJustBooked(initial.bookingId) || wasPending.current) setSettle(true);
    wasPending.current = false;
  }, [confirmed, initial.bookingId]);

  const when = `${formatDate(data.slotStart, data.timezone, { locale: data.locale })}, ${formatTime(data.slotStart, data.timezone, { locale: data.locale })}`;
  const bookHref = `/book/${data.orgSlug}`;
  const payHref = `/pay/${encodeURIComponent(data.bookingId)}`;
  const remaining = useRemaining(data.holdExpiresAt);
  const holdLive = !!data.holdExpiresAt && remaining !== 0;

  if (confirmed) return <Ticket data={data} when={when} settle={settle} />;

  const again = (
    <a href={bookHref} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
      Pick a new time
    </a>
  );

  if (
    data.status === 'expired' ||
    (data.status === 'pending_payment' && !holdLive && remaining != null)
  ) {
    return (
      <OutcomeCard title="Your hold ended" action={again}>
        Payment didn’t finish before the hold on {when} ran out, so the time was released. If your
        bank shows a charge, contact {data.businessName} and quote reference{' '}
        <strong className="text-ink">{data.referenceCode}</strong>.
      </OutcomeCard>
    );
  }
  if (data.status === 'cancelled') {
    const refunded =
      data.paymentStatus === 'refunded' || data.paymentStatus === 'partially_refunded';
    return (
      <OutcomeCard
        title="This booking was cancelled"
        action={
          <a href={bookHref} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
            Book another time
          </a>
        }
      >
        The booking for {when} (reference {data.referenceCode}) is cancelled.
        {refunded ? ' Your refund is on its way to the original payment method.' : ''}
      </OutcomeCard>
    );
  }
  if (data.status !== 'pending_payment') {
    return (
      <OutcomeCard
        title="This booking is closed"
        action={
          <a href={bookHref} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
            Book another time
          </a>
        }
      >
        Reference {data.referenceCode} for {when} is no longer active.
      </OutcomeCard>
    );
  }

  // --- Waiting for payment ----------------------------------------------------
  const resume = (label: string) => (
    <a href={payHref} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
      {label}
    </a>
  );
  const countdown = (
    <HoldCountdown until={data.holdExpiresAt} className="mt-3 text-sm text-ink-mute" />
  );

  if (data.paymentStatus === 'failed') {
    return (
      <OutcomeCard title="Payment didn’t go through" action={resume('Try payment again')}>
        Your bank declined or couldn’t finish the payment, so {when} isn’t booked yet. You haven’t
        been charged.
        {countdown}
      </OutcomeCard>
    );
  }
  if (initial.gatewayCancelled && !live) {
    return (
      <OutcomeCard title="Payment not finished" action={resume('Resume payment')}>
        You weren’t charged. {when} is still held for you while you finish paying.
        {countdown}
      </OutcomeCard>
    );
  }

  const stopped = polls >= MAX_POLLS && !status.isFetching;
  return (
    <OutcomeCard
      title={stopped ? 'Your payment is still processing' : 'Checking payment…'}
      action={
        <Button
          variant="outline"
          size="lg"
          pending={status.isFetching}
          onClick={() => {
            setPolls(0);
            void status.refetch();
          }}
        >
          Check again
        </Button>
      }
    >
      <span role="status" aria-live="polite" className="flex items-start gap-2">
        {stopped ? null : <Spinner className="mt-1" />}
        <span>
          {stopped
            ? `We haven’t heard back from the bank yet. There’s nothing more you need to do: you’ll get a confirmation as soon as ${when} is confirmed. Reference ${data.referenceCode}.`
            : `This usually takes a few seconds. We’ll show your booking for ${when} as soon as the bank confirms. Reference ${data.referenceCode}.`}
        </span>
      </span>
      {countdown}
    </OutcomeCard>
  );
}

function Ticket({ data, when, settle }: { data: ConfirmationData; when: string; settle: boolean }) {
  const zone = formatZone(data.timezone, data.slotStart, { locale: data.locale });
  const map = mapUrl(data.address);
  const amount = data.amountCents ?? 0;
  const money = data.currency ? formatMoney(amount, data.currency, { locale: data.locale }) : null;
  const price =
    data.paymentStatus === 'covered'
      ? { text: 'Covered by your membership', badge: null }
      : amount === 0 || !money
        ? { text: 'Free', badge: null }
        : data.paymentStatus === 'paid' || data.paymentStatus === 'partially_refunded'
          ? { text: money, badge: <Badge tone="success">Paid</Badge> }
          : { text: money, badge: <Badge tone="neutral">Pay at {data.businessName}</Badge> };
  const event: CalendarEvent = {
    uid: data.bookingId,
    title: `${data.serviceName ?? 'Booking'}, ${data.businessName}`,
    start: new Date(data.slotStart),
    end: new Date(data.slotEnd),
    location:
      data.meetingUrl ?? ([data.locationName, data.address].filter(Boolean).join(', ') || null),
    description: [
      `${data.resourceIsPlace ? 'Where' : 'With'}: ${data.resourceName}`,
      `Reference: ${data.referenceCode}`,
    ].join('\n'),
    url: data.meetingUrl,
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold leading-tight text-ink break-words sm:text-3xl">
        {data.firstName ? `You’re booked, ${data.firstName}.` : 'You’re booked.'}
      </h1>
      <p className="mt-2 text-base text-ink-mute">
        Your confirmation is on its way. Show your reference if you’re asked for it.
      </p>

      <section
        aria-label="Booking details"
        className={cn(
          'mt-6 overflow-hidden rounded-[var(--radius-container)] border border-border bg-surface',
          settle && 'animate-settle',
        )}
      >
        <div className="bg-accent px-5 py-4 text-accent-fg">
          <p className="font-display text-xl font-semibold tabular-nums leading-tight sm:text-2xl">
            <time dateTime={data.slotStart}>{when}</time>
          </p>
          <p className="mt-0.5 text-sm opacity-90">{zone}</p>
        </div>
        <dl className="grid gap-3 px-5 py-4 text-sm">
          {data.serviceName ? <Row label="Service" value={data.serviceName} /> : null}
          <Row
            label={data.resourceIsPlace ? data.resourceLabel : 'With'}
            value={data.resourceName}
          />
          {data.locationName || data.address ? (
            <Row
              label="Where"
              value={
                <>
                  {[data.locationName, data.address].filter(Boolean).join(', ')}
                  {map ? (
                    <a
                      href={map}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 flex min-h-11 items-center gap-1.5 font-medium text-ink underline underline-offset-4 sm:min-h-0"
                    >
                      <MapPin aria-hidden className="size-4" />
                      Open in Maps
                    </a>
                  ) : null}
                </>
              }
            />
          ) : null}
          <Row
            label="Price"
            value={
              <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
                {price.text}
                {price.badge}
              </span>
            }
          />
          <Row
            label="Reference"
            value={
              <span className="font-display font-semibold tabular-nums">{data.referenceCode}</span>
            }
          />
        </dl>
        {data.meetingUrl ? (
          <div className="border-t border-border px-5 py-4 text-sm">
            <p className="flex items-center gap-2 font-medium text-ink">
              <Video aria-hidden className="size-4" />
              Online session
            </p>
            <a
              href={data.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block break-all text-ink underline underline-offset-4"
            >
              {data.meetingUrl}
            </a>
            <p className="mt-1 text-ink-mute">Join from this link at your booking time.</p>
          </div>
        ) : null}
      </section>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="lg"
          onClick={() => downloadIcs(event, `${data.businessName}-${data.referenceCode}`)}
        >
          <CalendarPlus aria-hidden />
          Add to calendar
        </Button>
        <a
          href={googleCalendarUrl(event)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: 'outline', size: 'lg' })}
        >
          Google Calendar
        </a>
      </div>

      <p className="mt-6 text-sm leading-relaxed text-ink-mute">
        To change the time or cancel, use the link in your confirmation message, or contact{' '}
        {data.businessName}.
      </p>
      <a
        href={`/book/${data.orgSlug}`}
        className={cn(buttonVariants({ variant: 'link' }), 'mt-4 min-h-11 text-base')}
      >
        Book another
      </a>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
      <dt className="text-ink-mute">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{value}</dd>
    </div>
  );
}
