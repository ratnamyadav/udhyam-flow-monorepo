'use client';

import { formatDate, formatTime, formatZone } from '@udyamflow/tokens';
import {
  Button,
  buttonVariants,
  Notice,
  QueryError,
  Skeleton,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { useState } from 'react';
import { DateStrip } from '@/components/booking/date-strip';
import { OutcomeCard } from '@/components/public/outcome-card';
import { errorMessage } from '@/lib/errors';
import { addDaysYmd, ymdInZone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';

export function BookingManagement({
  bookingId,
  token,
  locale,
}: {
  bookingId: string;
  token: string;
  locale: string;
}) {
  const hasLink = !!bookingId && !!token;
  const confirm = useConfirm();
  const toast = useToast();
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [windowStart, setWindowStart] = useState<string | null>(null);

  // Token-checked: nothing about the booking is shown without a valid link.
  const status = trpc.booking.manageStatus.useQuery(
    { bookingId, token },
    { enabled: hasLink, retry: false },
  );
  const cancel = trpc.booking.cancelPublic.useMutation({
    onSuccess: () => {
      toast.success('Booking cancelled');
      void status.refetch();
    },
    onError: (err) => toast.error(errorMessage(err, 'The booking wasn’t cancelled. Try again.')),
  });
  const reschedule = trpc.booking.reschedulePublic.useMutation({
    onSuccess: () => {
      toast.success('Booking moved. We’ve sent you a new confirmation.');
      setMoving(false);
      setDate(null);
      void status.refetch();
    },
    onError: (err) => toast.error(errorMessage(err, 'The booking wasn’t moved. Try again.')),
  });

  if (!hasLink) {
    return (
      <OutcomeCard title="Manage your booking">
        Open the “Manage this booking” link from your confirmation message to change or cancel it.
      </OutcomeCard>
    );
  }
  if (status.isLoading) {
    return (
      <div role="status" aria-label="Loading your booking" className="grid gap-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-32" />
      </div>
    );
  }
  if (status.error || !status.data) {
    return (
      <>
        <h1 className="mb-4 text-2xl font-semibold text-ink">Manage your booking</h1>
        <QueryError
          title="We couldn’t open this booking"
          message={errorMessage(status.error, 'Check the link in your confirmation message.')}
          onRetry={() => void status.refetch()}
          retrying={status.isFetching}
        />
      </>
    );
  }

  const s = status.data;
  const tz = s.timezone;
  const when = (d: Date | string) =>
    `${formatDate(d, tz, { locale })}, ${formatTime(d, tz, { locale })}`;
  const today = ymdInZone(new Date(), tz);
  const pickedDate = date ?? today;
  const busy = cancel.isPending || reschedule.isPending;
  const cancelled = s.status === 'cancelled';

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold leading-tight text-ink">
          {cancelled ? 'Booking cancelled' : 'Manage your booking'}
        </h1>
        <p className="mt-1 text-base text-ink-mute">{s.orgName}</p>
      </div>

      <section className="rounded-[var(--radius-container)] border border-border bg-surface">
        <div className="border-b border-border px-5 py-4">
          <p className="font-display text-xl font-semibold leading-tight text-ink tabular-nums">
            <time dateTime={new Date(s.slotStart).toISOString()}>{when(s.slotStart)}</time>
          </p>
          <p className="text-sm text-ink-mute">{formatZone(tz, s.slotStart, { locale })}</p>
        </div>
        <dl className="grid gap-2 px-5 py-4 text-sm">
          {s.serviceName ? (
            <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
              <dt className="text-ink-mute">Service</dt>
              <dd className="text-ink">{s.serviceName}</dd>
            </div>
          ) : null}
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
            <dt className="text-ink-mute">With</dt>
            <dd className="text-ink">{s.resourceName}</dd>
          </div>
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
            <dt className="text-ink-mute">Reference</dt>
            <dd className="font-display font-semibold text-ink tabular-nums">{s.referenceCode}</dd>
          </div>
        </dl>
      </section>

      {s.canReschedule ? (
        moving ? (
          <section aria-labelledby="move-title" className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="move-title" className="text-lg font-semibold text-ink">
                Pick a new time
              </h2>
              <Button variant="ghost" onClick={() => setMoving(false)}>
                Keep current time
              </Button>
            </div>
            <DateStrip
              labelId="move-date"
              today={today}
              lastDay={addDaysYmd(today, 90)}
              windowStart={windowStart ?? today}
              onWindowChange={setWindowStart}
              date={pickedDate}
              onPick={setDate}
              counts={undefined}
              locale={locale}
            />
            <ManageSlots
              bookingId={bookingId}
              token={token}
              date={pickedDate}
              timezone={tz}
              locale={locale}
              disabled={busy}
              onPick={async (slot) => {
                const ok = await confirm({
                  title: `Move your booking to ${when(slot.start)}?`,
                  body: 'You’ll get a new confirmation. Your current time is released.',
                  confirmLabel: 'Move booking',
                  cancelLabel: 'Keep current time',
                });
                if (ok) reschedule.mutate({ bookingId, token, slotStart: slot.start });
              }}
            />
          </section>
        ) : (
          <div>
            <Button variant="outline" size="lg" onClick={() => setMoving(true)} disabled={busy}>
              Change the time
            </Button>
          </div>
        )
      ) : null}

      {s.canCancel ? (
        <div>
          <Button
            variant="danger-ghost"
            size="lg"
            pending={cancel.isPending}
            disabled={busy}
            onClick={async () => {
              const ok = await confirm({
                title: 'Cancel this booking?',
                body: `${when(s.slotStart)} goes back on ${s.orgName}’s booking page. This can’t be undone.`,
                confirmLabel: 'Cancel booking',
                cancelLabel: 'Keep booking',
                tone: 'danger',
              });
              if (ok) cancel.mutate({ bookingId, token });
            }}
          >
            Cancel booking
          </Button>
        </div>
      ) : s.cannotChangeReason && !cancelled ? (
        <Notice>{s.cannotChangeReason}</Notice>
      ) : null}
      {cancelled ? (
        <p className="text-base text-ink-mute">
          This booking is cancelled. You can book a new time from {s.orgName}’s booking page.
        </p>
      ) : null}
    </div>
  );
}

function ManageSlots({
  bookingId,
  token,
  date,
  timezone,
  locale,
  disabled,
  onPick,
}: {
  bookingId: string;
  token: string;
  date: string;
  timezone: string;
  locale: string;
  disabled: boolean;
  onPick: (slot: { start: string }) => void;
}) {
  const slots = trpc.booking.managementSlots.useQuery({ bookingId, token, date }, { retry: false });
  if (slots.error) {
    return (
      <QueryError
        message={errorMessage(slots.error)}
        onRetry={() => void slots.refetch()}
        retrying={slots.isFetching}
      />
    );
  }
  // DaySlots needs the public slot query; management slots come from a
  // token-checked query instead, so render the same grid directly.
  if (slots.isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading free times"
        className="grid grid-cols-3 gap-2 sm:grid-cols-4"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    );
  }
  const list = slots.data?.slots ?? [];
  if (list.length === 0) {
    return <p className="text-sm text-ink-mute">No free times that day. Try another day.</p>;
  }
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Free times">
      {list.map((slot) => (
        <li key={slot.start}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(slot)}
            className={buttonVariants({
              variant: 'outline',
              className: 'h-11 w-full font-display text-base tabular-nums',
            })}
          >
            {formatTime(slot.start, timezone, { locale })}
          </button>
        </li>
      ))}
    </ul>
  );
}
