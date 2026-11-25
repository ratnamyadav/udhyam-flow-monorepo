'use client';

import { useState } from 'react';
import { addDaysYmd, ymdInZone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';
import { Modal } from './modal';

// Staff-side booking tools shared by the dashboard and the bookings list:
// walk-in / phone bookings, rescheduling and desk payments. The same
// procedures back the owner mobile app.

const inputClass =
  'w-full text-[13px] bg-surface border border-border rounded-md px-2.5 py-2 text-ink';
const labelClass = 'block text-[11px] uppercase tracking-wider text-ink-soft font-mono mb-1';
const BOOKABLE_DAYS = 90;

type Slot = { start: string; end: string; displayTime: string };

function money(cents: number, currency: string | null) {
  const value = cents / 100;
  if (!currency) return value.toFixed(2);
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function SlotGrid({
  slots,
  loading,
  error,
  selected,
  onSelect,
}: {
  slots: Slot[];
  loading: boolean;
  error: string | null;
  selected: string | null;
  onSelect: (s: Slot) => void;
}) {
  if (loading) return <div className="text-[12px] text-ink-mute">Loading free times…</div>;
  if (error) return <div className="text-[12px] text-danger">{error}</div>;
  if (!slots.length)
    return (
      <div className="text-[12px] text-ink-mute">
        No free times on this day. Try another date or person.
      </div>
    );
  return (
    <div className="flex flex-wrap gap-1.5" role="listbox" aria-label="Free times">
      {slots.map((s) => {
        const on = s.start === selected;
        return (
          <button
            key={s.start}
            type="button"
            role="option"
            aria-selected={on}
            onClick={() => onSelect(s)}
            className={`px-2.5 py-1.5 rounded-md border text-[12px] font-mono tabular-nums ${
              on
                ? 'border-transparent text-[var(--accent-fg)]'
                : 'border-border bg-surface text-ink hover:bg-surface-mute'
            }`}
            style={on ? { background: 'var(--accent)' } : undefined}
          >
            {s.displayTime}
          </button>
        );
      })}
    </div>
  );
}

function DateField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: string;
  min: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      aria-label={label}
      type="date"
      className={inputClass}
      value={value}
      min={min}
      max={addDaysYmd(min, BOOKABLE_DAYS)}
      onChange={(e) => e.target.value && onChange(e.target.value)}
    />
  );
}

// --- New booking ------------------------------------------------------------

export function NewBookingButton({
  defaultLocationId,
  className,
  style,
  label = '+ New booking',
}: {
  defaultLocationId?: string;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} style={style} onClick={() => setOpen(true)}>
        {label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="New booking">
        {open ? (
          <NewBookingForm defaultLocationId={defaultLocationId} onDone={() => setOpen(false)} />
        ) : null}
      </Modal>
    </>
  );
}

function NewBookingForm({
  defaultLocationId,
  onDone,
}: {
  defaultLocationId?: string;
  onDone: () => void;
}) {
  const utils = trpc.useUtils();
  const locations = trpc.location.list.useQuery();
  const resources = trpc.resource.list.useQuery();
  const services = trpc.service.list.useQuery();

  const [locationId, setLocationId] = useState(defaultLocationId ?? '');
  const [resourceId, setResourceId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notify, setNotify] = useState(true);

  const location = locations.data?.find((l) => l.id === locationId) ?? locations.data?.[0];
  const resourcesHere = (resources.data ?? []).filter((r) => r.locationId === location?.id);
  const resource = resourcesHere.find((r) => r.id === resourceId) ?? resourcesHere[0];
  const eligible = (services.data ?? []).filter(
    (s) => !resource || s.resourceIds.length === 0 || s.resourceIds.includes(resource.id),
  );
  const serviceRequired = eligible.length > 0;
  const service =
    eligible.find((s) => s.id === serviceId) ?? (eligible.length === 1 ? eligible[0] : undefined);
  const tz = location?.timezone ?? 'UTC';
  const today = ymdInZone(new Date(), tz);
  const effectiveDate = date || today;

  const slots = trpc.booking.listSlotsForStaff.useQuery(
    {
      locationId: location?.id ?? '',
      resourceId: resource?.id ?? '',
      serviceId: service?.id,
      date: effectiveDate,
    },
    { enabled: !!location && !!resource && (!serviceRequired || !!service) },
  );

  const create = trpc.booking.createForStaff.useMutation({
    onSuccess: async () => {
      await utils.booking.invalidate();
      onDone();
    },
    onError: (err) => {
      if (err.data?.code === 'CONFLICT') {
        setSlot(null);
        void slots.refetch();
      }
    },
  });

  const emailOk = !email.trim() || /^\S+@\S+\.\S+$/.test(email.trim());
  const canSave =
    !!location &&
    !!resource &&
    !!slot &&
    name.trim().length >= 2 &&
    (!serviceRequired || !!service) &&
    emailOk &&
    !create.isPending;

  function resetSlot() {
    setSlot(null);
    create.reset();
  }

  if (locations.isLoading || resources.isLoading || services.isLoading) {
    return <div className="text-[13px] text-ink-mute">Loading…</div>;
  }
  if (!locations.data?.length || !resources.data?.length) {
    return (
      <div className="text-[13px] text-ink-mute">
        Add a location and the people or rooms you book under Settings first.
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSave || !location || !resource || !slot) return;
        create.mutate({
          locationId: location.id,
          resourceId: resource.id,
          serviceId: service?.id,
          customerName: name.trim(),
          customerPhone: phone.trim() || undefined,
          customerEmail: email.trim() || undefined,
          slotStart: slot.start,
          notifyCustomer: notify,
        });
      }}
    >
      <p className="text-[12px] text-ink-mute">
        For walk-ins and phone bookings. It's confirmed straight away; any price is marked due so
        you can take payment at the desk.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(locations.data?.length ?? 0) > 1 && (
          <label className="sm:col-span-2">
            <span className={labelClass}>Location</span>
            <select
              className={inputClass}
              value={location?.id ?? ''}
              onChange={(e) => {
                setLocationId(e.target.value);
                setResourceId('');
                setServiceId('');
                setDate('');
                resetSlot();
              }}
            >
              {locations.data?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span className={labelClass}>With</span>
          <select
            className={inputClass}
            value={resource?.id ?? ''}
            onChange={(e) => {
              setResourceId(e.target.value);
              resetSlot();
            }}
          >
            {resourcesHere.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {serviceRequired && (
          <label>
            <span className={labelClass}>Service</span>
            <select
              className={inputClass}
              value={service?.id ?? ''}
              onChange={(e) => {
                setServiceId(e.target.value);
                resetSlot();
              }}
            >
              {!service && <option value="">Choose…</option>}
              {eligible.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.durationMin} min ·{' '}
                  {s.priceCents > 0 ? money(s.priceCents, s.currency) : 'Free'}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="sm:col-span-2">
          <span className={labelClass}>Date · {tz}</span>
          <DateField
            label="Date"
            value={effectiveDate}
            min={today}
            onChange={(v) => {
              setDate(v);
              resetSlot();
            }}
          />
        </div>
      </div>

      {serviceRequired && !service ? (
        <div className="text-[12px] text-ink-mute">Choose a service to see free times.</div>
      ) : (
        <SlotGrid
          slots={slots.data?.slots ?? []}
          loading={slots.isLoading}
          error={slots.error?.message ?? null}
          selected={slot?.start ?? null}
          onSelect={(s) => {
            setSlot(s);
            create.reset();
          }}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="sm:col-span-2">
          <span className={labelClass}>Customer name</span>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            required
            minLength={2}
          />
        </label>
        <label>
          <span className={labelClass}>Phone</span>
          <input
            className={inputClass}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="For WhatsApp / SMS reminders"
          />
        </label>
        <label>
          <span className={labelClass}>Email</span>
          <input
            className={inputClass}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="optional"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[13px] text-ink">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        Send the customer a confirmation
      </label>

      {create.error && <div className="text-[12px] text-danger">{create.error.message}</div>}

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onDone}
          className="px-3.5 py-2 rounded-md text-[13px] font-medium border border-border bg-surface text-ink"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!canSave}
          className="px-3.5 py-2 rounded-md text-[13px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
          style={{ background: 'var(--accent)' }}
        >
          {create.isPending ? 'Booking…' : slot ? `Book ${slot.displayTime}` : 'Pick a time'}
        </button>
      </div>
    </form>
  );
}

// --- Reschedule -------------------------------------------------------------

export type ReschedulableBooking = {
  id: string;
  customerName: string;
  locationId: string;
  resourceId: string;
  slotStart: Date;
  slotEnd: Date;
  timezone: string;
};

export function RescheduleDialog({
  booking,
  onClose,
  onDone,
}: {
  booking: ReschedulableBooking | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  return (
    <Modal
      open={!!booking}
      onClose={onClose}
      title={booking ? `Reschedule ${booking.customerName}` : 'Reschedule'}
    >
      {booking ? <RescheduleForm booking={booking} onClose={onClose} onDone={onDone} /> : null}
    </Modal>
  );
}

function RescheduleForm({
  booking,
  onClose,
  onDone,
}: {
  booking: ReschedulableBooking;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const utils = trpc.useUtils();
  const resources = trpc.resource.list.useQuery();
  const tz = booking.timezone;
  const today = ymdInZone(new Date(), tz);
  const durationMin = Math.round((+booking.slotEnd - +booking.slotStart) / 60_000);
  const [resourceId, setResourceId] = useState(booking.resourceId);
  const [date, setDate] = useState(() => {
    const current = ymdInZone(booking.slotStart, tz);
    return current >= today ? current : today;
  });
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notify, setNotify] = useState(true);
  const here = (resources.data ?? []).filter((r) => r.locationId === booking.locationId);

  const slots = trpc.booking.listSlotsForStaff.useQuery({
    locationId: booking.locationId,
    resourceId,
    date,
    excludeBookingId: booking.id,
    durationMin,
  });
  const move = trpc.booking.reschedule.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.booking.invalidate();
      const when = new Date(vars.slotStart).toLocaleString([], {
        timeZone: tz,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      onDone(`Moved ${booking.customerName} to ${when}.`);
    },
    onError: (err) => {
      if (err.data?.code === 'CONFLICT') {
        setSlot(null);
        void slots.refetch();
      }
    },
  });
  const currentStart = booking.slotStart.toISOString();
  const free = (slots.data?.slots ?? []).filter(
    (s) => !(s.start === currentStart && resourceId === booking.resourceId),
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!slot) return;
        move.mutate({
          id: booking.id,
          slotStart: slot.start,
          resourceId: resourceId !== booking.resourceId ? resourceId : undefined,
          notifyCustomer: notify,
        });
      }}
    >
      <p className="text-[12px] text-ink-mute">
        Currently{' '}
        {booking.slotStart.toLocaleString([], {
          timeZone: tz,
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })}{' '}
        · {durationMin} min · {tz}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {here.length > 1 && (
          <label>
            <span className={labelClass}>With</span>
            <select
              className={inputClass}
              value={resourceId}
              onChange={(e) => {
                setResourceId(e.target.value);
                setSlot(null);
                move.reset();
              }}
            >
              {here.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={here.length > 1 ? '' : 'sm:col-span-2'}>
          <span className={labelClass}>New date</span>
          <DateField
            label="New date"
            value={date}
            min={today}
            onChange={(v) => {
              setDate(v);
              setSlot(null);
              move.reset();
            }}
          />
        </div>
      </div>
      <SlotGrid
        slots={free}
        loading={slots.isLoading}
        error={slots.error?.message ?? null}
        selected={slot?.start ?? null}
        onSelect={(s) => {
          setSlot(s);
          move.reset();
        }}
      />
      <label className="flex items-center gap-2 text-[13px] text-ink">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        Tell the customer the new time
      </label>
      {move.error && <div className="text-[12px] text-danger">{move.error.message}</div>}
      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 rounded-md text-[13px] font-medium border border-border bg-surface text-ink"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!slot || move.isPending}
          className="px-3.5 py-2 rounded-md text-[13px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
          style={{ background: 'var(--accent)' }}
        >
          {move.isPending ? 'Moving…' : slot ? `Move to ${slot.displayTime}` : 'Pick a new time'}
        </button>
      </div>
    </form>
  );
}

// --- Desk payment -----------------------------------------------------------

export const PAY_METHOD_LABELS: Record<string, string> = {
  cash: 'cash',
  upi: 'UPI at desk',
  card: 'card at desk',
  other: 'at desk',
};

/** Payment providers that took the money online (refundable through UdyamFlow). */
export function isOnlinePayment(provider: string | null | undefined) {
  return provider === 'stripe' || provider === 'cashfree';
}

/** "Mark paid ▾" — records cash / UPI / card taken at the desk. */
export function MarkPaidControl({
  bookingId,
  disabled,
  onDone,
  onError,
}: {
  bookingId: string;
  disabled?: boolean;
  onDone: (message: string) => void;
  onError: (err: { message: string }) => void;
}) {
  const utils = trpc.useUtils();
  const markPaid = trpc.booking.markPaid.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.booking.invalidate();
      onDone(`Marked paid (${PAY_METHOD_LABELS[vars.method] ?? vars.method}).`);
    },
    onError,
  });
  return (
    <select
      aria-label="Mark as paid"
      className="bg-transparent text-ink-mute hover:text-ink cursor-pointer"
      value=""
      disabled={disabled || markPaid.isPending}
      onChange={(e) => {
        const method = e.target.value as 'cash' | 'upi' | 'card' | 'other';
        if (method) markPaid.mutate({ id: bookingId, method });
      }}
    >
      <option value="">{markPaid.isPending ? 'Saving…' : 'Mark paid…'}</option>
      <option value="cash">Cash</option>
      <option value="upi">UPI</option>
      <option value="card">Card</option>
      <option value="other">Other</option>
    </select>
  );
}
