'use client';

import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatMoney,
  formatTime,
  formatZone,
  PROFESSIONS,
  type ProfessionId,
  zoneDiffers,
} from '@udyamflow/tokens';
import {
  Button,
  type ButtonProps,
  buttonVariants,
  Checkbox,
  Dialog,
  EmptyState,
  Field,
  FormError,
  Input,
  Notice,
  QueryError,
  Select,
  Skeleton,
  useToast,
} from '@udyamflow/ui';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { errorCode, errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';
import { addDaysYmd, minutesInZone, noonOf, ymdInZone } from '@/lib/zoned-time';
import { CustomerLookup } from './customer-lookup';
import { type Slot, SlotPicker } from './slot-picker';

// Staff-side booking: walk-ins and phone bookings, and rescheduling. The
// same procedures back the owner mobile app.

const BOOKABLE_DAYS = 90;
const EMAIL_RE = /^\S+@\S+\.\S+$/;

export type NewBookingPrefill = {
  locationId?: string;
  resourceId?: string;
  /** YYYY-MM-DD in the location's timezone. */
  date?: string;
  /** Minutes from local midnight; the matching free time is pre-picked. */
  minutes?: number;
};

// --- New booking ------------------------------------------------------------

export function NewBookingButton({
  prefill,
  label = 'New booking',
  onCreated,
  ...props
}: Omit<ButtonProps, 'onClick'> & {
  prefill?: NewBookingPrefill;
  label?: string;
  onCreated?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...props} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        {label}
      </Button>
      <NewBookingDialog
        open={open}
        onClose={() => setOpen(false)}
        prefill={prefill}
        onCreated={onCreated}
      />
    </>
  );
}

export function NewBookingDialog({
  open,
  onClose,
  prefill,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  prefill?: NewBookingPrefill;
  onCreated?: (id: string) => void;
}) {
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setDirty(false);
    onClose();
  };
  const canClose = useDialogGuard(dirty, close, {
    title: 'Discard this booking?',
    body: "The customer details you've entered will be lost.",
    confirmLabel: 'Discard booking',
    cancelLabel: 'Keep editing',
  });
  return (
    <Dialog
      open={open}
      onClose={close}
      canClose={canClose}
      title="New booking"
      description="For walk-ins and phone bookings. It's confirmed straight away."
      size="lg"
    >
      {open ? (
        <NewBookingForm
          prefill={prefill}
          onDirty={setDirty}
          onCancel={() => {
            if (canClose()) close();
          }}
          onDone={(id) => {
            close();
            onCreated?.(id);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function NewBookingForm({
  prefill,
  onDirty,
  onCancel,
  onDone,
}: {
  prefill?: NewBookingPrefill;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onDone: (id: string) => void;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const formId = useId();
  const locations = trpc.location.list.useQuery();
  const resources = trpc.resource.list.useQuery();
  const services = trpc.service.list.useQuery();
  const settings = trpc.tenant.getSettings.useQuery();
  const profession =
    PROFESSIONS[(settings.data?.profession as ProfessionId) ?? 'doctor'] ?? PROFESSIONS.doctor;

  const [locationId, setLocationId] = useState(prefill?.locationId ?? '');
  const [resourceId, setResourceId] = useState(prefill?.resourceId ?? '');
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState(prefill?.date ?? '');
  const [allowPast, setAllowPast] = useState<boolean | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<
    Partial<Record<'service' | 'slot' | 'name' | 'email', string>>
  >({});
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const serviceRef = useRef<HTMLSelectElement>(null);
  const autoPicked = useRef(false);

  useEffect(() => {
    onDirty(!!(name.trim() || phone.trim() || email.trim()));
  }, [name, phone, email, onDirty]);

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
  const now = new Date();
  const today = ymdInZone(now, tz);
  const effectiveDate = date && date >= today ? date : today;
  const isToday = effectiveDate === today;
  // A click on earlier time today (from the day view) opens past times.
  const pastByDefault =
    isToday && prefill?.minutes != null && prefill.minutes < minutesInZone(now, tz);
  const showPast = isToday && (allowPast ?? pastByDefault);

  const slots = trpc.booking.listSlotsForStaff.useQuery(
    {
      locationId: location?.id ?? '',
      resourceId: resource?.id ?? '',
      serviceId: service?.id,
      date: effectiveDate,
      allowPast: showPast || undefined,
    },
    { enabled: !!location && !!resource && (!serviceRequired || !!service) },
  );

  // Pre-pick the time that was clicked on the day view.
  useEffect(() => {
    if (autoPicked.current || prefill?.minutes == null || !slots.data) return;
    autoPicked.current = true;
    const list = slots.data.slots;
    const exact = list.find((s) => minutesInZone(s.start, tz) === prefill.minutes);
    const next = exact ?? list.find((s) => minutesInZone(s.start, tz) >= (prefill.minutes ?? 0));
    if (next) setSlot(next);
  }, [slots.data, prefill?.minutes, tz]);

  const create = trpc.booking.createForStaff.useMutation({
    onSuccess: async (res, vars) => {
      await Promise.all([utils.booking.invalidate(), utils.customer.invalidate()]);
      toast.success(`Booked ${vars.customerName}, ${formatDateTime(vars.slotStart, tz)}`);
      onDone(res.id);
    },
    onError: (err) => {
      if (errorCode(err) === 'CONFLICT') {
        setSlot(null);
        void slots.refetch();
      }
    },
  });

  function resetSlot() {
    setSlot(null);
    create.reset();
    setErrors((e) => ({ ...e, slot: undefined }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (serviceRequired && !service) next.service = 'Choose a service.';
    if (!slot) next.slot = 'Pick a time.';
    if (name.trim().length < 2) next.name = "Enter the customer's name.";
    if (email.trim() && !EMAIL_RE.test(email.trim())) next.email = 'Check the email address.';
    setErrors(next);
    if (next.service) return serviceRef.current?.focus();
    if (next.slot) return slotRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    if (next.name) return nameRef.current?.focus();
    if (next.email) return emailRef.current?.focus();
    if (!location || !resource || !slot) return;
    create.mutate({
      locationId: location.id,
      resourceId: resource.id,
      serviceId: service?.id,
      customerName: name.trim(),
      customerPhone: phone.trim() || undefined,
      customerEmail: email.trim() || undefined,
      slotStart: slot.start,
      notifyCustomer: notify,
      allowPast: showPast || undefined,
    });
  }

  if (locations.isLoading || resources.isLoading || services.isLoading) {
    return (
      <div role="status" aria-label="Loading" className="space-y-4">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  const loadError = locations.error ?? resources.error ?? services.error;
  if (loadError) {
    return (
      <QueryError
        message={errorMessage(loadError)}
        onRetry={() => {
          void locations.refetch();
          void resources.refetch();
          void services.refetch();
        }}
      />
    );
  }
  if (!locations.data?.length || !resources.data?.length) {
    return (
      <EmptyState
        title={`Add a location and a ${profession.resourceLabel.toLowerCase()} first`}
        body="Bookings are made with someone (or a court or room) at a location."
        action={
          <Link
            href={locations.data?.length ? '/settings/resources' : '/settings/locations'}
            className={buttonVariants()}
          >
            {locations.data?.length ? 'Add a team member' : 'Add a location'}
          </Link>
        }
      />
    );
  }

  const zoneNote = zoneDiffers(tz) ? ` (${formatZone(tz)})` : '';
  const started = !!slot && new Date(slot.start) < now;
  const price = service
    ? formatMoney(service.priceCents, service.currency, { free: 'Free' })
    : null;

  return (
    <form id={formId} noValidate onSubmit={submit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(locations.data?.length ?? 0) > 1 ? (
          <Field label="Location" className="sm:col-span-2">
            <Select
              value={location?.id ?? ''}
              onChange={(e) => {
                setLocationId(e.target.value);
                setResourceId('');
                setServiceId('');
                resetSlot();
              }}
            >
              {locations.data?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="With">
          <Select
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
          </Select>
        </Field>
        {serviceRequired ? (
          <Field label="Service" error={errors.service}>
            <Select
              ref={serviceRef}
              value={service?.id ?? ''}
              onChange={(e) => {
                setServiceId(e.target.value);
                setErrors((x) => ({ ...x, service: undefined }));
                resetSlot();
              }}
            >
              {!service ? <option value="">Choose a service</option> : null}
              {eligible.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}, {formatDuration(s.durationMin)},{' '}
                  {formatMoney(s.priceCents, s.currency, { free: 'free' })}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label={`Date${zoneNote}`} className={serviceRequired ? 'sm:col-span-2' : ''}>
          <Input
            type="date"
            value={effectiveDate}
            min={today}
            max={addDaysYmd(today, BOOKABLE_DAYS)}
            onChange={(e) => {
              if (!e.target.value) return;
              setDate(e.target.value);
              resetSlot();
            }}
          />
        </Field>
      </div>

      {isToday ? (
        <Checkbox
          checked={showPast}
          onCheckedChange={(v) => {
            setAllowPast(v);
            resetSlot();
          }}
          label="Show times that already started today"
          description="For a walk-in who's already here, or a visit you're recording afterwards."
        />
      ) : null}

      <div ref={slotRef} className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p id={`${formId}-time`} className="text-sm font-medium text-ink">
            Time
          </p>
          <p className="text-xs text-ink-soft">
            {formatDate(noonOf(effectiveDate), 'UTC')}
            {zoneNote}
          </p>
        </div>
        {serviceRequired && !service ? (
          <p className="text-sm text-ink-mute">Choose a service to see free times.</p>
        ) : slots.error ? (
          <QueryError message={errorMessage(slots.error)} onRetry={() => void slots.refetch()} />
        ) : !slots.isLoading && !slots.data?.slots.length ? (
          <Notice>
            No free times with {resource?.name ?? 'them'} on this day. Try another day
            {resourcesHere.length > 1 ? ' or someone else' : ''}.
          </Notice>
        ) : (
          <SlotPicker
            label="Time"
            slots={slots.data?.slots ?? []}
            loading={slots.isLoading}
            timeZone={tz}
            value={slot?.start ?? null}
            now={showPast ? now : undefined}
            invalid={!!errors.slot}
            describedBy={errors.slot ? `${formId}-slot-error` : undefined}
            onChange={(s) => {
              setSlot(s);
              create.reset();
              setErrors((x) => ({ ...x, slot: undefined }));
            }}
          />
        )}
        {errors.slot ? (
          <p id={`${formId}-slot-error`} className="text-xs font-medium text-danger">
            {errors.slot}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <CustomerLookup
            inputRef={nameRef}
            value={name}
            picked={!!pickedId}
            error={errors.name}
            onChange={(v) => {
              setName(v);
              setPickedId(null);
              setErrors((x) => ({ ...x, name: undefined }));
            }}
            onPick={(c) => {
              setName(c.name);
              setPhone(c.phone);
              setEmail(c.email);
              setPickedId(c.id);
              setErrors((x) => ({ ...x, name: undefined, email: undefined }));
            }}
          />
        </div>
        <Field label="Phone" optional hint="For WhatsApp and SMS reminders">
          <Input
            type="tel"
            autoComplete="off"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <Field label="Email" optional error={errors.email}>
          <Input
            ref={emailRef}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((x) => ({ ...x, email: undefined }));
            }}
          />
        </Field>
      </div>

      <Checkbox
        checked={notify}
        onCheckedChange={setNotify}
        label="Send the customer a confirmation"
        description="By the channels you've turned on, to the phone or email given."
      />

      {slot ? (
        <div className="rounded-[var(--radius-control)] bg-surface-mute px-4 py-3 text-sm text-ink">
          <p>
            <span className="font-semibold">{service ? service.name : profession.bookingNoun}</span>{' '}
            with {resource?.name}, {formatDate(slot.start, tz)} at {formatTime(slot.start, tz)}
            {service ? `, ${formatDuration(service.durationMin)}` : ''}.
          </p>
          {price ? (
            <p className="mt-0.5 text-ink-mute">
              {service && service.priceCents > 0
                ? `${price}, to collect at the desk or by a payment link.`
                : 'No charge.'}
            </p>
          ) : null}
        </div>
      ) : null}
      {started ? (
        <Notice tone="warning" title="This time has already started">
          The booking is recorded at {formatTime(slot.start, tz)} as a walk-in.
        </Notice>
      ) : null}

      <FormError>{create.error ? errorMessage(create.error) : null}</FormError>

      <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-wrap-reverse justify-end gap-2 border-t border-border bg-surface px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" pending={create.isPending}>
          {slot ? `Book ${formatTime(slot.start, tz)}` : 'Book'}
        </Button>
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
}: {
  booking: ReschedulableBooking | null;
  onClose: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setDirty(false);
    onClose();
  };
  const canClose = useDialogGuard(dirty, close, {
    title: 'Keep the current time?',
    body: "You've picked a new time but haven't moved the booking.",
    confirmLabel: 'Keep current time',
    cancelLabel: 'Keep choosing',
  });
  return (
    <Dialog
      open={!!booking}
      onClose={close}
      canClose={canClose}
      title={booking ? `Reschedule ${booking.customerName}` : 'Reschedule'}
      description={
        booking
          ? `Now ${formatDateTime(booking.slotStart, booking.timezone)}${zoneDiffers(booking.timezone) ? ` (${formatZone(booking.timezone)})` : ''}`
          : undefined
      }
      size="lg"
    >
      {booking ? (
        <RescheduleForm
          booking={booking}
          onDirty={setDirty}
          onCancel={() => {
            if (canClose()) close();
          }}
          onDone={close}
        />
      ) : null}
    </Dialog>
  );
}

function RescheduleForm({
  booking,
  onDirty,
  onCancel,
  onDone,
}: {
  booking: ReschedulableBooking;
  onDirty: (d: boolean) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const resources = trpc.resource.list.useQuery();
  const tz = booking.timezone;
  const today = ymdInZone(new Date(), tz);
  const length = Math.round((+booking.slotEnd - +booking.slotStart) / 60_000);
  const [resourceId, setResourceId] = useState(booking.resourceId);
  const [date, setDate] = useState(() => {
    const current = ymdInZone(booking.slotStart, tz);
    return current >= today ? current : today;
  });
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notify, setNotify] = useState(true);
  const [slotError, setSlotError] = useState<string | null>(null);
  const here = (resources.data ?? []).filter((r) => r.locationId === booking.locationId);

  useEffect(() => onDirty(!!slot), [slot, onDirty]);

  const slots = trpc.booking.listSlotsForStaff.useQuery({
    locationId: booking.locationId,
    resourceId,
    date,
    excludeBookingId: booking.id,
    durationMin: length,
  });
  const move = trpc.booking.reschedule.useMutation({
    onSuccess: async (_res, vars) => {
      await Promise.all([utils.booking.invalidate(), utils.customer.listBookings.invalidate()]);
      toast.success(`Moved ${booking.customerName} to ${formatDateTime(vars.slotStart, tz)}`);
      onDone();
    },
    onError: (err) => {
      if (errorCode(err) === 'CONFLICT') {
        setSlot(null);
        void slots.refetch();
      }
    },
  });
  const currentStart = booking.slotStart.toISOString();
  const free = useMemo(
    () =>
      (slots.data?.slots ?? []).filter(
        (s) => !(s.start === currentStart && resourceId === booking.resourceId),
      ),
    [slots.data, currentStart, resourceId, booking.resourceId],
  );

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!slot) {
          setSlotError('Pick a new time.');
          return;
        }
        move.mutate({
          id: booking.id,
          slotStart: slot.start,
          resourceId: resourceId !== booking.resourceId ? resourceId : undefined,
          notifyCustomer: notify,
        });
      }}
    >
      <p className="text-sm text-ink-mute">
        The booking keeps its length of {formatDuration(length)}.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {here.length > 1 ? (
          <Field label="With">
            <Select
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
            </Select>
          </Field>
        ) : null}
        <Field label="New date" className={here.length > 1 ? '' : 'sm:col-span-2'}>
          <Input
            type="date"
            value={date}
            min={today}
            max={addDaysYmd(today, BOOKABLE_DAYS)}
            onChange={(e) => {
              if (!e.target.value) return;
              setDate(e.target.value);
              setSlot(null);
              move.reset();
            }}
          />
        </Field>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-ink">New time</p>
        {slots.error ? (
          <QueryError message={errorMessage(slots.error)} onRetry={() => void slots.refetch()} />
        ) : !slots.isLoading && free.length === 0 ? (
          <Notice>No free times on this day. Try another day.</Notice>
        ) : (
          <SlotPicker
            label="New time"
            slots={free}
            loading={slots.isLoading}
            timeZone={tz}
            value={slot?.start ?? null}
            invalid={!!slotError}
            onChange={(s) => {
              setSlot(s);
              setSlotError(null);
              move.reset();
            }}
          />
        )}
        {slotError ? <p className="text-xs font-medium text-danger">{slotError}</p> : null}
      </div>
      <Checkbox
        checked={notify}
        onCheckedChange={setNotify}
        label="Tell the customer the new time"
      />
      <FormError>{move.error ? errorMessage(move.error) : null}</FormError>
      <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-wrap-reverse justify-end gap-2 border-t border-border bg-surface px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" pending={move.isPending}>
          {slot ? `Move to ${formatTime(slot.start, tz)}` : 'Move booking'}
        </Button>
      </div>
    </form>
  );
}
