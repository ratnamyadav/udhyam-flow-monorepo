'use client';

import { Button, Input, Label } from '@udyamflow/ui';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ymdInZone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';

function formatWhen(date: Date | string, timeZone: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(new Date(date));
  } catch {
    return new Date(date).toLocaleString();
  }
}

export function BookingManagement() {
  const params = useSearchParams();
  const bookingId = params.get('booking') ?? '';
  const token = params.get('token') ?? '';
  const hasLink = !!bookingId && !!token;

  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');

  // Token-checked: nothing about the booking is shown without a valid link.
  const status = trpc.booking.manageStatus.useQuery(
    { bookingId, token },
    { enabled: hasLink, retry: false },
  );
  const slots = trpc.booking.managementSlots.useQuery(
    { bookingId, token, date },
    { enabled: hasLink && !!date && !!status.data?.canReschedule, retry: false },
  );
  const cancel = trpc.booking.cancelPublic.useMutation({
    onSuccess: () => {
      setMessage('Your booking is cancelled.');
      void status.refetch();
    },
  });
  const reschedule = trpc.booking.reschedulePublic.useMutation({
    onSuccess: () => {
      setMessage('Your booking has a new time. We’ve sent you a fresh confirmation.');
      setDate('');
      void status.refetch();
    },
  });

  const busy = cancel.isPending || reschedule.isPending;
  const error = status.error ?? slots.error ?? cancel.error ?? reschedule.error;
  const s = status.data;
  const today = s ? ymdInZone(new Date(), s.timezone) : '';

  return (
    <main className="max-w-xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-ink">
      <h1 className="text-[28px] sm:text-3xl font-medium tracking-tight">Manage your booking</h1>

      {!hasLink ? (
        <p className="mt-4 text-[15px] text-ink-mute leading-relaxed">
          Open the “Manage this booking” link from your confirmation email.
        </p>
      ) : status.isLoading ? (
        <p className="mt-4 text-ink-mute">Loading…</p>
      ) : s ? (
        <>
          <section className="mt-6 bg-surface border border-border rounded-xl p-5">
            <div className="text-[15px] font-medium">{s.orgName}</div>
            <div className="text-[14px] text-ink-mute mt-1">
              {[s.serviceName, s.resourceName].filter(Boolean).join(' with ')}
            </div>
            <div className="text-[15px] mt-3">
              {formatWhen(s.slotStart, s.timezone)}{' '}
              <span className="text-ink-mute text-[13px]">({s.timezone})</span>
            </div>
            <div className="text-[13px] text-ink-mute mt-2">
              Reference {s.referenceCode}
              {s.status === 'cancelled' ? ', cancelled' : ''}
            </div>
          </section>

          {s.canReschedule && (
            <section className="mt-8">
              <h2 className="text-lg font-medium">Change the time</h2>
              <p className="text-[14px] text-ink-mute mt-1">
                Same {s.resourceName ? 'person' : 'place'} and service; pick a new day and time.
              </p>
              <div className="mt-4 max-w-[240px] space-y-1.5">
                <Label htmlFor="new-date">New date</Label>
                <Input
                  id="new-date"
                  type="date"
                  min={today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              {slots.isFetching && <p className="mt-3 text-ink-mute text-[14px]">Checking…</p>}
              {slots.data && slots.data.slots.length === 0 && (
                <p className="mt-3 text-[14px] text-ink-mute">
                  No free times that day. Try another.
                </p>
              )}
              {slots.data && slots.data.slots.length > 0 && (
                <>
                  <p className="mt-4 text-[14px] text-ink-mute">Free times</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {slots.data.slots.map((slot) => (
                      <Button
                        key={slot.start}
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(`Move your booking to ${slot.displayTime} on ${date}?`)
                          ) {
                            reschedule.mutate({ bookingId, token, slotStart: slot.start });
                          }
                        }}
                      >
                        {slot.displayTime}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {s.canCancel ? (
            <section className="mt-10">
              <h2 className="text-lg font-medium">Cancel</h2>
              <Button
                variant="outline"
                className="mt-3 text-danger border-danger/40 hover:bg-danger/10"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Cancel this booking? This can’t be undone.')) {
                    cancel.mutate({ bookingId, token });
                  }
                }}
              >
                {cancel.isPending ? 'Cancelling…' : 'Cancel booking'}
              </Button>
            </section>
          ) : s.cannotChangeReason ? (
            <p className="mt-8 text-[14px] text-ink-mute leading-relaxed">{s.cannotChangeReason}</p>
          ) : null}
        </>
      ) : null}

      {error && (
        <p role="alert" className="mt-6 text-[14px] text-danger">
          {error.message}
        </p>
      )}
      <p role="status" className="mt-4 text-[14px] text-success">
        {message}
      </p>
    </main>
  );
}
