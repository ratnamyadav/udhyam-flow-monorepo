'use client';

import { formatDuration, formatMoney, type TenantTheme } from '@udyamflow/tokens';
import { Button, cn, Field, FormError, Input, Notice } from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type BookingLayout,
  defaultHeadline,
  defaultIntro,
  professionFor,
  wordingFor,
} from '@/lib/booking-copy';
import { errorCode, errorMessage } from '@/lib/errors';
import { composePhone, DIAL_CODES, defaultDialCode, phoneDigits, splitPhone } from '@/lib/phone';
import { publicThemeStyle } from '@/lib/theme';
import { addDaysYmd, ymdInZone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';
import { BusinessContact } from '../public/business-contact';
import { HoldCountdown } from '../public/countdown';
import { TenantMark } from '../public/tenant-mark';
import {
  type BookingDraft,
  type HeldBooking,
  markJustBooked,
  readDraft,
  writeDraft,
} from './booking-draft';
import { DateStrip, STRIP_DAYS } from './date-strip';
import { dayLabel, dayNumberLabel, slotTime, weekdayLabel } from './format';
import { RadioCard, RadioGroup } from './radio';
import { DaySlots, type InitialSlots, type Slot } from './slot-grid';
import { TimezoneHint } from './timezone-hint';
import { TrustFooter } from './trust-footer';

export type { InitialSlots, SlotQueryArgs } from './slot-grid';

type Density = 'compact' | 'comfortable';

export type BookingLocation = {
  id: string;
  name: string;
  address: string | null;
  timezone: string;
  currency?: string;
};

export type BookingResource = {
  id: string;
  name: string;
  title: string | null;
  avatar: string | null;
  locationId: string;
};

export type BookingService = {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  currency: string;
  isOnline?: boolean;
  /** A paid booking is charged online before it's confirmed (a gateway is set up). */
  payOnline?: boolean;
  /** Empty = offered by every resource. */
  resourceIds: string[];
};

type DayCounts = { timezone: string; days: { date: string; count: number }[] };
export type AvailabilityArgs = {
  orgSlug: string;
  locationId: string;
  resourceId: string;
  serviceId?: string;
  from: string;
  days: number;
};
/** Free-time counts the server loaded for the opening selection. */
export type InitialDays = { args: AvailabilityArgs; data: DayCounts };

type SelectedSlot = { start: string; end: string; date: string };
type Errors = Partial<Record<'slot' | 'name' | 'phone' | 'email', string>>;

// The server accepts bookings up to 90 days ahead (inclusive of today+90).
const HORIZON_DAYS = 90;
const CHUNK_DAYS = 42;
const WEEK_COLUMNS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sameAvailability = (a: AvailabilityArgs, b: AvailabilityArgs) =>
  a.orgSlug === b.orgSlug &&
  a.locationId === b.locationId &&
  a.resourceId === b.resourceId &&
  (a.serviceId ?? null) === (b.serviceId ?? null) &&
  a.from === b.from &&
  a.days === b.days;

function daysBetween(a: string, b: string) {
  return Math.round(
    (new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86_400_000,
  );
}

export function BookingInterface({
  orgSlug,
  theme,
  locations,
  resources,
  services = [],
  layout,
  density = 'comfortable',
  headline,
  intro,
  source,
  membershipId,
  initialSlots,
  initialDays,
  locale,
  membershipsHref,
}: {
  orgSlug: string;
  theme: TenantTheme;
  locations: BookingLocation[];
  resources: BookingResource[];
  services?: BookingService[];
  layout: BookingLayout;
  density?: Density;
  /** Tenant's custom headline; null/blank = the profession's default. */
  headline?: string | null;
  /** Tenant's custom intro paragraph (plain text); null/blank = default. */
  intro?: string | null;
  /** Raw `?source=` attribution, forwarded to booking.create (sanitized there). */
  source?: string;
  membershipId?: string;
  initialSlots?: InitialSlots | null;
  initialDays?: InitialDays | null;
  /** Visitor locale from the request, so server and client format alike. */
  locale: string;
  /** Link to the memberships page when the business sells any. */
  membershipsHref?: string | null;
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const profession = professionFor(theme.profession);
  const words = wordingFor(profession);
  const dense = density === 'compact';

  // --- Selection --------------------------------------------------------------
  const [locationId, setLocationId] = useState<string | null>(null);
  const location = locations.find((l) => l.id === locationId) ?? locations[0] ?? null;
  const timezone = location?.timezone ?? 'UTC';

  const visibleResources = useMemo(
    () => resources.filter((r) => r.locationId === location?.id),
    [resources, location?.id],
  );
  const [resourceId, setResourceId] = useState<string | null>(null);
  const resource = visibleResources.find((r) => r.id === resourceId) ?? visibleResources[0] ?? null;

  const eligibleServices = useMemo(
    () =>
      resource
        ? services.filter((s) => s.resourceIds.length === 0 || s.resourceIds.includes(resource.id))
        : [],
    [services, resource],
  );
  const [serviceId, setServiceId] = useState<string | null>(null);
  // The server requires a service whenever the resource offers any.
  const service = eligibleServices.find((s) => s.id === serviceId) ?? eligibleServices[0] ?? null;

  const benefit = trpc.membership.benefit.useQuery(
    { orgSlug, subscriptionId: membershipId ?? '' },
    { enabled: !!membershipId },
  );
  const membershipCovers =
    !membershipId || (!!service && !!benefit.data?.serviceIds.includes(service.id));

  // --- Dates ------------------------------------------------------------------
  const today = ymdInZone(new Date(), timezone);
  const lastDay = addDaysYmd(today, HORIZON_DAYS);
  const slotsEnabled = !!resource && !!location;
  const baseArgs = {
    orgSlug,
    locationId: location?.id ?? '',
    resourceId: resource?.id ?? '',
    serviceId: service?.id,
  };

  // Availability in three chunks covering the horizon. The first always
  // loads; later ones load when the strip shows them, or when the earlier
  // chunks have no free day (to find "next available").
  const chunkArgs = [0, 1, 2].map(
    (k): AvailabilityArgs => ({
      ...baseArgs,
      from: addDaysYmd(today, k * CHUNK_DAYS),
      days: k < 2 ? CHUNK_DAYS : HORIZON_DAYS - 2 * CHUNK_DAYS + 1,
    }),
  );
  const [windowState, setWindowState] = useState<string | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);

  const hasFree = (d?: DayCounts) => !!d?.days.some((x) => x.count > 0);
  const chunkFor = (ymd: string) => Math.min(2, Math.floor(daysBetween(today, ymd) / CHUNK_DAYS));
  const availOpts = (k: number) => ({
    staleTime: 60_000,
    initialData:
      k === 0 && initialDays && sameAvailability(initialDays.args, chunkArgs[0]!)
        ? initialDays.data
        : undefined,
  });
  const c0 = trpc.booking.availableDays.useQuery(chunkArgs[0]!, {
    ...availOpts(0),
    enabled: slotsEnabled,
  });
  const provisionalDate = pickedDate ?? today;
  const provisionalWindow = windowState ?? provisionalDate;
  const wantChunk = (k: number) =>
    chunkFor(provisionalWindow) === k ||
    chunkFor(addDaysYmd(provisionalWindow, STRIP_DAYS - 1)) === k ||
    chunkFor(provisionalDate) === k;
  const c1 = trpc.booking.availableDays.useQuery(chunkArgs[1]!, {
    ...availOpts(1),
    enabled: slotsEnabled && (wantChunk(1) || (!!c0.data && !hasFree(c0.data))),
  });
  const c2 = trpc.booking.availableDays.useQuery(chunkArgs[2]!, {
    ...availOpts(2),
    enabled:
      slotsEnabled &&
      (wantChunk(2) || (!!c0.data && !hasFree(c0.data) && !!c1.data && !hasFree(c1.data))),
  });
  const counts = useMemo(() => {
    if (!c0.data) return undefined;
    const m = new Map<string, number>();
    for (const c of [c0.data, c1.data, c2.data])
      for (const d of c?.days ?? []) m.set(d.date, d.count);
    return m;
  }, [c0.data, c1.data, c2.data]);
  const firstFree = useMemo(() => {
    if (!counts) return null;
    return [...counts.entries()].sort().find(([, n]) => n > 0)?.[0] ?? null;
  }, [counts]);
  const searchedAll = !!c0.data && !!c1.data && !!c2.data;
  const nothingFree = searchedAll && !firstFree;

  // Until the customer picks a day, open on the first day with free times.
  const date = pickedDate ?? firstFree ?? today;
  const alignedWindow = addDaysYmd(
    today,
    Math.floor(daysBetween(today, date) / STRIP_DAYS) * STRIP_DAYS,
  );
  const windowStart = windowState ?? alignedWindow;
  const nextFreeAfter = (ymd: string) =>
    counts ? ([...counts.entries()].sort().find(([d, n]) => d > ymd && n > 0)?.[0] ?? null) : null;

  // --- Customer + booking state -------------------------------------------------
  const [selected, setSelected] = useState<SelectedSlot | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const defaultDial = defaultDialCode(location?.currency ?? services[0]?.currency, timezone);
  const [dialCode, setDialCode] = useState<string | null>(null);
  const dial = dialCode ?? defaultDial;
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const [held, setHeld] = useState<HeldBooking | null>(null);
  const [restored, setRestored] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const timesRef = useRef<HTMLDivElement>(null);

  // Restore picks, details and a held booking after a refresh or Back from
  // the payment page. Runs once after hydration so the server HTML matches.
  // biome-ignore lint/correctness/useExhaustiveDependencies: restore once on mount
  useEffect(() => {
    const d = readDraft(orgSlug);
    if (d) {
      if (d.locationId && locations.some((l) => l.id === d.locationId)) setLocationId(d.locationId);
      if (d.resourceId && resources.some((r) => r.id === d.resourceId)) setResourceId(d.resourceId);
      if (d.serviceId && services.some((s) => s.id === d.serviceId)) setServiceId(d.serviceId);
      if (d.date) setPickedDate(d.date);
      if (d.slot && new Date(d.slot.start).getTime() > Date.now()) setSelected(d.slot);
      setName(d.name);
      setEmail(d.email);
      if (d.dialCode) setDialCode(d.dialCode);
      setPhone(d.phone);
      if (d.held && (!d.held.expiresAt || new Date(d.held.expiresAt).getTime() > Date.now())) {
        setHeld(d.held);
      }
    }
    setRestored(true);
  }, []);

  const draft = useCallback(
    (over: Partial<BookingDraft> = {}): Omit<BookingDraft, 'v' | 'savedAt'> => ({
      locationId,
      resourceId,
      serviceId,
      date: pickedDate,
      slot: selected,
      name,
      email,
      dialCode: dial,
      phone,
      held,
      ...over,
    }),
    [locationId, resourceId, serviceId, pickedDate, selected, name, email, dial, phone, held],
  );
  useEffect(() => {
    if (restored) writeDraft(orgSlug, draft());
  }, [restored, orgSlug, draft]);

  // A restored hold: confirm it's still waiting for payment.
  const heldStatus = trpc.booking.publicStatus.useQuery(
    { bookingId: held?.id ?? '' },
    { enabled: !!held, retry: false, refetchOnWindowFocus: true },
  );
  useEffect(() => {
    const s = heldStatus.data;
    if (!held || !s) return;
    if (s.status === 'confirmed' || s.status === 'completed') {
      router.replace(`/book/${orgSlug}/confirmation?booking=${encodeURIComponent(held.id)}`);
    } else if (s.status !== 'pending_payment') {
      setHeld(null);
      setNotice('The hold on your time ended before payment went through. Pick a time again.');
    }
  }, [heldStatus.data, held, orgSlug, router]);
  const holdUntil = heldStatus.data?.holdExpiresAt ?? held?.expiresAt ?? null;

  // Back from the gateway restores this page from the back/forward cache
  // with "Opening payment…" still showing; reset it.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setRedirecting(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const clearHoldAndSlot = () => {
    setSelected(null);
    setHeld(null);
    setFormError(null);
    setErrors((e) => ({ ...e, slot: undefined }));
  };

  // --- Validation ---------------------------------------------------------------
  const validate = (): Errors => {
    const e: Errors = {};
    if (!selected && !held) e.slot = 'Pick a time.';
    if (name.trim().length < 2) e.name = 'Enter your name.';
    const mail = email.trim();
    const digits = phoneDigits(phone);
    if (!mail && digits === 0) {
      e.phone = `Add a phone number or email so ${theme.name} can reach you.`;
    } else {
      if (digits > 0 && digits < 6) e.phone = 'Check the phone number — it looks too short.';
      if (mail && !EMAIL_RE.test(mail))
        e.email = 'Check the email — it should look like name@example.com.';
    }
    return e;
  };
  // After the first failed submit, errors clear as the customer fixes them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: validate reads the same state
  useEffect(() => {
    if (submitted) setErrors(validate());
  }, [submitted, selected, held, name, email, phone]);

  const focusFirstError = (e: Errors) => {
    if (e.slot) {
      const target =
        timesRef.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ??
        timesRef.current?.querySelector<HTMLElement>('button') ??
        timesRef.current;
      timesRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target?.focus({ preventScroll: true });
    } else if (e.name) nameRef.current?.focus();
    else if (e.phone) phoneRef.current?.focus();
    else if (e.email) emailRef.current?.focus();
  };

  // --- Mutations ----------------------------------------------------------------
  const createCheckout = trpc.payment.createCheckout.useMutation();
  const invalidateAvailability = () => {
    void utils.booking.listSlots.invalidate();
    void utils.booking.availableDays.invalidate();
  };

  async function startCheckout(bookingId: string) {
    setFormError(null);
    setRedirecting(true);
    try {
      const checkout = await createCheckout.mutateAsync({ bookingId });
      window.location.assign(checkout.redirectUrl);
    } catch (err) {
      setRedirecting(false);
      const code = errorCode(err);
      if (code === 'PRECONDITION_FAILED' || code === 'NOT_FOUND') {
        // The hold lapsed or the booking moved on: start over.
        setHeld(null);
        setSelected(null);
        invalidateAvailability();
        setFormError('The hold on your time ended before payment. Pick a time again.');
        return;
      }
      setFormError(
        `The payment page didn't open. ${errorMessage(err, 'Try again in a moment.')} Your time is still held.`,
      );
    }
  }

  const create = trpc.booking.create.useMutation({
    onSuccess: async (res, vars) => {
      markJustBooked(res.id);
      if (res.requiresPayment) {
        const h: HeldBooking = {
          id: res.id,
          slotStart: vars.slotStart,
          slotEnd: vars.slotEnd ?? vars.slotStart,
          expiresAt: res.holdExpiresAt ? new Date(res.holdExpiresAt).toISOString() : null,
        };
        setHeld(h);
        // Save before leaving: the effect may not run before the redirect.
        writeDraft(orgSlug, draft({ held: h, slot: null }));
        setSelected(null);
        await startCheckout(res.id);
        return;
      }
      // Free / pay-at-venue / membership: confirmed now. Keep the details
      // for "Book another", drop the picks.
      writeDraft(orgSlug, draft({ held: null, slot: null, date: null }));
      router.push(`/book/${orgSlug}/confirmation?booking=${encodeURIComponent(res.id)}`);
    },
    onError: (err) => {
      if (err.data?.code === 'CONFLICT') {
        setSelected(null);
        invalidateAvailability();
        setErrors((e) => ({ ...e, slot: 'Someone just booked that time. Pick another.' }));
        setTimeout(() => focusFirstError({ slot: 'x' }), 50);
        return;
      }
      const zod = (
        err.data as { zodError?: { fieldErrors?: Record<string, string[]> } } | undefined
      )?.zodError?.fieldErrors;
      if (zod?.customerPhone?.[0]) {
        setErrors((e) => ({ ...e, phone: zod.customerPhone![0] }));
        phoneRef.current?.focus();
        return;
      }
      setFormError(errorMessage(err, "The booking didn't go through. Try again."));
    },
  });

  function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setFormError(null);
    setNotice(null);
    if (held) {
      void startCheckout(held.id);
      return;
    }
    const e = validate();
    setSubmitted(true);
    setErrors(e);
    if (Object.values(e).some(Boolean)) {
      focusFirstError(e);
      return;
    }
    if (!selected || !resource || !location) return;
    if (membershipId && !(benefit.data && membershipCovers)) {
      setFormError(
        benefit.isLoading
          ? 'Still checking your membership. Try again in a moment.'
          : `Your membership doesn't cover this. Pick a covered service, or book without the membership.`,
      );
      return;
    }
    create.mutate({
      orgSlug,
      resourceId: resource.id,
      locationId: location.id,
      serviceId: service?.id,
      customerName: name.trim(),
      customerEmail: email.trim() || undefined,
      customerPhone: composePhone(dial, phone) || undefined,
      slotStart: selected.start,
      slotEnd: selected.end,
      source,
      membershipId,
    });
  }

  // --- Derived copy -------------------------------------------------------------
  const busy = create.isPending || redirecting;
  const price = service && service.priceCents > 0 ? service.priceCents : 0;
  const priceText = service ? formatMoney(price, service.currency, { free: 'Free' }) : null;
  const payNow = !membershipId && price > 0 && !!service?.payOnline;
  const ctaLabel = redirecting
    ? 'Opening payment…'
    : held
      ? 'Resume payment'
      : membershipId
        ? 'Book with membership'
        : payNow
          ? `Continue to pay ${priceText}`
          : 'Confirm booking';
  const priceNote = membershipId
    ? 'Covered by your membership'
    : !service || price === 0
      ? priceText
      : payNow
        ? `${priceText}, paid online to confirm`
        : `${priceText}, pay at ${theme.name}`;
  const pickedStart = held?.slotStart ?? selected?.start ?? null;
  const whenText = pickedStart
    ? `${dayLabel(held ? ymdInZone(new Date(held.slotStart), timezone) : selected!.date, locale)}, ${slotTime(pickedStart, timezone, locale)}`
    : null;

  const selectSlot = (s: Slot, d: string) => {
    setHeld(null);
    setNotice(null);
    setFormError(null);
    setSelected({ start: s.start, end: s.end, date: d });
  };
  const resetFrom = (level: 'location' | 'resource' | 'service' | 'date') => {
    if (level === 'location') setResourceId(null);
    if (level === 'location' || level === 'resource') setServiceId(null);
    if (level !== 'date') {
      setPickedDate(null);
      setWindowState(null);
    }
    setSelected(null);
    setHeld(null);
  };

  // --- Not taking bookings yet --------------------------------------------------
  const bookable = locations.some((l) => resources.some((r) => r.locationId === l.id));
  const rootStyle = publicThemeStyle(theme);

  const Brand = (
    <div className="flex min-w-0 items-center gap-3">
      <TenantMark theme={theme} />
      <div className="min-w-0 break-words">
        <p className="font-display text-lg font-semibold leading-tight text-ink">{theme.name}</p>
        {location?.name ? <p className="text-sm text-ink-mute">{location.name}</p> : null}
      </div>
    </div>
  );

  if (!bookable) {
    return (
      <div className="min-h-dvh bg-bg" style={rootStyle} data-density={density}>
        <main id="main" className="mx-auto max-w-[560px] px-4 py-8 sm:py-14">
          {Brand}
          <h1 className="mt-8 text-2xl font-semibold leading-tight text-ink sm:text-3xl">
            Not taking online bookings yet
          </h1>
          <p className="mt-3 text-base text-ink-mute">
            {theme.name} hasn’t opened online booking. Check back soon
            {locations[0]?.address ? ', or visit them in person.' : '.'}
          </p>
          <TrustFooter
            className="mt-8"
            businessName={theme.name}
            phone={theme.phone}
            email={theme.email}
            address={locations[0]?.address}
            membershipsHref={membershipsHref}
          />
        </main>
      </div>
    );
  }

  // --- Sections -----------------------------------------------------------------
  const customHeadline = headline?.trim() || null;
  const customIntro = intro?.trim() || null;
  const Title = (
    <>
      <h1 className="text-2xl font-semibold leading-tight text-ink break-words sm:text-3xl">
        {customHeadline ??
          defaultHeadline(profession, visibleResources.length === 1 ? resource?.name : null)}
      </h1>
      <p className="mt-2 max-w-[56ch] whitespace-pre-line text-base leading-relaxed text-ink-mute break-words">
        {customIntro ?? defaultIntro(profession)}
      </p>
    </>
  );

  const sectionTitle = (id: string, text: string) => (
    <h2 id={id} className="mb-2 text-base font-semibold text-ink">
      {text}
    </h2>
  );

  const LocationPicker =
    locations.length > 1 ? (
      <section className="min-w-0">
        {sectionTitle('bk-location', 'Location')}
        <RadioGroup
          labelledBy="bk-location"
          className="grid grid-cols-1 gap-[var(--gap,8px)] sm:grid-cols-2"
        >
          {locations.map((l, i) => (
            <RadioCard
              key={l.id}
              checked={l.id === location?.id}
              tabbable={l.id === location?.id || (!location && i === 0)}
              onSelect={() => {
                if (l.id === location?.id) return;
                setLocationId(l.id);
                resetFrom('location');
              }}
            >
              <span className="block text-sm font-medium text-ink">{l.name}</span>
              {l.address ? <span className="block text-sm text-ink-mute">{l.address}</span> : null}
            </RadioCard>
          ))}
        </RadioGroup>
      </section>
    ) : null;

  const PersonPicker = (cols: string) =>
    visibleResources.length > 1 ? (
      <section className="min-w-0">
        {sectionTitle('bk-person', profession.resourceLabel)}
        <RadioGroup labelledBy="bk-person" className={cn('grid gap-[var(--gap,8px)]', cols)}>
          {visibleResources.map((r) => (
            <RadioCard
              key={r.id}
              checked={r.id === resource?.id}
              tabbable={r.id === resource?.id}
              onSelect={() => {
                if (r.id === resource?.id) return;
                setResourceId(r.id);
                resetFrom('resource');
              }}
            >
              <span className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-surface-mute text-xs font-semibold text-ink-mute"
                >
                  {r.avatar ?? r.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{r.name}</span>
                  {r.title ? <span className="block text-sm text-ink-mute">{r.title}</span> : null}
                </span>
              </span>
            </RadioCard>
          ))}
        </RadioGroup>
      </section>
    ) : resource ? (
      <section className="min-w-0">
        {sectionTitle('bk-person', profession.resourceLabel)}
        <p className="text-sm text-ink">
          <span className="font-medium">{resource.name}</span>
          {resource.title ? <span className="text-ink-mute"> · {resource.title}</span> : null}
        </p>
      </section>
    ) : null;

  const ServicePicker =
    eligibleServices.length > 0 ? (
      <section className="min-w-0">
        {sectionTitle('bk-service', 'Service')}
        <RadioGroup
          labelledBy="bk-service"
          className="grid grid-cols-1 gap-[var(--gap,8px)] sm:grid-cols-2"
        >
          {eligibleServices.map((s) => (
            <RadioCard
              key={s.id}
              checked={s.id === service?.id}
              tabbable={s.id === service?.id}
              onSelect={() => {
                if (s.id === service?.id) return;
                setServiceId(s.id);
                resetFrom('service');
              }}
            >
              <span className="block text-sm font-medium text-ink">{s.name}</span>
              <span className="block text-sm text-ink-mute tabular-nums">
                {formatDuration(s.durationMin)},{' '}
                {formatMoney(s.priceCents, s.currency, { free: 'free' })}
                {s.isOnline ? ', online' : ''}
              </span>
            </RadioCard>
          ))}
        </RadioGroup>
      </section>
    ) : null;

  const DateSection = (
    <section className="min-w-0">
      <DateStrip
        labelId="bk-date"
        today={today}
        lastDay={lastDay}
        windowStart={windowStart}
        onWindowChange={setWindowState}
        date={date}
        onPick={(d) => {
          setPickedDate(d);
          if (selected && selected.date !== d) setSelected(null);
        }}
        counts={counts}
        locale={locale}
        onPrefetch={(d) => {
          if (slotsEnabled) void utils.booking.listSlots.prefetch({ ...baseArgs, date: d });
        }}
      />
      <TimezoneHint timezone={timezone} locale={locale} className="mt-2" />
    </section>
  );

  const emptyDay = (day: string, compact?: boolean) => {
    const next = nextFreeAfter(day);
    if (compact) return <p className="py-2 text-sm text-ink-soft">No free times</p>;
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-dashed border-border-strong px-4 py-3">
        <p className="text-sm text-ink-mute">
          {nothingFree
            ? `No free times in the next three months. Contact ${theme.name} to book.`
            : `No free times on ${dayLabel(day, locale)}.`}
        </p>
        {nothingFree ? <BusinessContact phone={theme.phone} email={theme.email} lead="" /> : null}
        {next ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPickedDate(next);
              setWindowState(null);
            }}
          >
            Next available: {dayLabel(next, locale)}
          </Button>
        ) : null}
      </div>
    );
  };

  const timesError = errors.slot ? (
    <p id="bk-times-error" className="mt-2 text-sm font-medium text-danger">
      {errors.slot}
    </p>
  ) : null;

  const TimesSection = (
    <section className="min-w-0" ref={timesRef} tabIndex={-1} aria-labelledby="bk-times">
      {sectionTitle('bk-times', `Time, ${dayLabel(date, locale)}`)}
      <DaySlots
        args={{ ...baseArgs, date }}
        enabled={slotsEnabled}
        initialSlots={initialSlots}
        selectedStart={selected?.start ?? null}
        onSelect={(s) => selectSlot(s, date)}
        timezone={timezone}
        locale={locale}
        gridClassName="grid-cols-3 sm:grid-cols-4"
        empty={emptyDay(date)}
        invalid={!!errors.slot}
        describedBy={errors.slot ? 'bk-times-error' : undefined}
      />
      {timesError}
    </section>
  );

  // Inline layout: one column per day from the picked date (phones: one).
  const weekDays = Array.from({ length: WEEK_COLUMNS }, (_, i) => addDaysYmd(date, i)).filter(
    (d) => d <= lastDay,
  );
  const WeekSection = (
    <section className="min-w-0" ref={timesRef} tabIndex={-1} aria-labelledby="bk-times">
      {sectionTitle('bk-times', 'Time')}
      <div
        className="grid grid-cols-1 gap-[var(--gap,12px)] md:grid-cols-[repeat(var(--week-cols),minmax(0,1fr))]"
        style={{ '--week-cols': String(weekDays.length) } as React.CSSProperties}
      >
        {weekDays.map((d, i) => (
          <div key={d} className={i === 0 ? 'min-w-0' : 'hidden min-w-0 md:block'}>
            <h3 className="mb-2 text-sm font-medium text-ink">
              {d === today ? 'Today' : weekdayLabel(d, locale)}{' '}
              <span className="font-normal text-ink-mute tabular-nums">
                {dayNumberLabel(d, locale)}
              </span>
            </h3>
            <DaySlots
              args={{ ...baseArgs, date: d }}
              enabled={slotsEnabled}
              initialSlots={initialSlots}
              selectedStart={selected?.start ?? null}
              onSelect={(s) => selectSlot(s, d)}
              timezone={timezone}
              locale={locale}
              gridClassName="grid-cols-3 sm:grid-cols-4 md:grid-cols-1"
              skeletonCount={4}
              empty={emptyDay(d, i !== 0)}
              invalid={!!errors.slot}
              describedBy={errors.slot ? 'bk-times-error' : undefined}
            />
          </div>
        ))}
      </div>
      {timesError}
    </section>
  );

  const membershipNote = membershipId ? (
    <Notice
      tone={benefit.data && membershipCovers ? 'success' : 'neutral'}
      title={benefit.data?.planName ?? 'Membership'}
    >
      {benefit.data
        ? membershipCovers
          ? `${benefit.data.remaining == null ? 'Unlimited sessions' : `${benefit.data.remaining} session${benefit.data.remaining === 1 ? '' : 's'} left`} this cycle. This booking uses one. Use the email or phone number on your membership.`
          : `Your membership doesn't include ${service?.name ?? 'this'}. Pick a covered service, or book without the membership.`
        : benefit.isLoading
          ? 'Checking your membership…'
          : 'There are no membership sessions available right now. You can still book and pay separately.'}
    </Notice>
  ) : null;

  const DetailsSection = (
    <section className="min-w-0" aria-labelledby="bk-details">
      {sectionTitle('bk-details', 'Your details')}
      <div className="grid gap-3">
        <Field label="Name" error={errors.name} required>
          <Input
            ref={nameRef}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="Phone"
            error={errors.phone}
            hint={errors.phone ? undefined : 'Phone or email — we need one to confirm.'}
          >
            <PhoneInput
              inputRef={phoneRef}
              dial={dial}
              onDial={setDialCode}
              value={phone}
              onChange={setPhone}
            />
          </Field>
          <Field label="Email" error={errors.email} optional={!!phone.trim()}>
            <Input
              ref={emailRef}
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
        </div>
        <p className="text-sm text-ink-soft">
          Your details go only to {theme.name}, for this booking.
        </p>
        {membershipNote}
      </div>
    </section>
  );

  const summaryLine = [service?.name, resource?.name].filter(Boolean).join(' with ');
  const SubmitSection = (
    <div className="grid gap-3">
      {notice ? <Notice tone="warning">{notice}</Notice> : null}
      {held ? (
        <Notice
          tone="warning"
          title={`We’re holding ${whenText ?? 'your time'} for you`}
          action={
            <Button type="button" variant="ghost" size="sm" onClick={clearHoldAndSlot}>
              Pick another time
            </Button>
          }
        >
          Payment isn’t finished yet.{' '}
          <HoldCountdown
            until={holdUntil}
            className="inline"
            onExpire={() => {
              setHeld(null);
              invalidateAvailability();
              setNotice('The hold on your time ended before payment. Pick a time again.');
            }}
          />
        </Notice>
      ) : null}
      <FormError>{formError}</FormError>
      <div className="hidden rounded-[var(--radius-container)] border border-border bg-surface p-4 md:block">
        <dl className="grid gap-1 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-ink-mute">{summaryLine || words.noun}</dt>
            <dd className="text-right font-medium text-ink tabular-nums">
              {whenText ?? 'Pick a time'}
            </dd>
          </div>
          {priceNote ? (
            <div className="flex justify-between gap-4">
              <dt className="text-ink-mute">Price</dt>
              <dd className="text-right text-ink tabular-nums">{priceNote}</dd>
            </div>
          ) : null}
        </dl>
        <Button type="submit" variant="accent" size="lg" pending={busy} className="mt-4 w-full">
          {ctaLabel}
        </Button>
      </div>
    </div>
  );

  // Phones: the summary and button stay in reach at the bottom.
  const StickyBar = (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-pop md:hidden">
      <div className="mx-auto flex max-w-[640px] items-center gap-3">
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate font-medium text-ink tabular-nums">{whenText ?? 'Pick a time'}</p>
          <p className="truncate text-ink-mute">
            {[service?.name, priceNote].filter(Boolean).join(', ')}
          </p>
        </div>
        <Button
          type="submit"
          form="booking-form"
          variant="accent"
          size="lg"
          pending={busy}
          className="shrink-0"
        >
          {ctaLabel}
        </Button>
      </div>
    </div>
  );

  const Footer = (
    <TrustFooter
      className="mt-10"
      businessName={theme.name}
      phone={theme.phone}
      email={theme.email}
      address={location?.address}
      membershipsHref={membershipsHref}
    />
  );

  const formProps = {
    id: 'booking-form',
    onSubmit,
    noValidate: true,
    'aria-label': `Book with ${theme.name}`,
  };
  const pad = dense ? 'gap-6' : 'gap-8';

  if (layout === 'sidebar') {
    return (
      <div className="min-h-dvh bg-bg pb-28 md:pb-0" style={rootStyle} data-density={density}>
        <main
          id="main"
          className="grid min-h-dvh grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)]"
        >
          <aside
            aria-label={theme.name}
            className={cn(
              'grid min-w-0 content-start gap-6 border-b border-border bg-surface px-4 py-5 sm:p-6 md:border-r md:border-b-0',
              !dense && 'lg:p-8',
            )}
          >
            {Brand}
            {LocationPicker}
            {PersonPicker('grid-cols-1')}
            {service ? (
              <p className="text-sm leading-relaxed text-ink-mute">
                {service.name} takes{' '}
                <strong className="text-ink">{formatDuration(service.durationMin)}</strong>.
              </p>
            ) : null}
          </aside>
          <div className={cn('min-w-0 px-4 py-6 sm:p-6 md:p-8', !dense && 'lg:p-12')}>
            <form {...formProps} className={cn('grid max-w-[640px]', pad)}>
              <div>{Title}</div>
              {ServicePicker}
              {DateSection}
              {TimesSection}
              {DetailsSection}
              {SubmitSection}
            </form>
            <div className="max-w-[640px]">{Footer}</div>
          </div>
        </main>
        {StickyBar}
      </div>
    );
  }

  if (layout === 'stacked') {
    return (
      <div
        className={cn('min-h-dvh bg-bg p-3 pb-28 sm:p-6 md:pb-12', !dense && 'md:p-12')}
        style={rootStyle}
        data-density={density}
      >
        <main id="main" className="mx-auto max-w-[760px]">
          <div className="overflow-hidden rounded-[var(--radius-container)] border border-border bg-surface">
            {/* Tinted header: tenant ink on tenant tint (checked for contrast in
                Branding); the page is always light, so it stays readable. */}
            <header className="bg-accent-soft px-4 py-5 text-accent-ink sm:px-6 sm:py-6 md:px-8 md:py-7">
              <div className="flex items-center gap-3">
                <TenantMark theme={theme} />
                <div className="min-w-0 break-words">
                  <p className="font-display text-lg font-semibold leading-tight">{theme.name}</p>
                  {location?.name ? <p className="text-sm opacity-90">{location.name}</p> : null}
                </div>
              </div>
              <h1 className="mt-5 text-2xl font-semibold leading-tight break-words sm:text-3xl">
                {customHeadline ??
                  defaultHeadline(
                    profession,
                    visibleResources.length === 1 ? resource?.name : null,
                  )}
              </h1>
              <p className="mt-2 max-w-[56ch] whitespace-pre-line text-base leading-relaxed break-words">
                {customIntro ?? defaultIntro(profession)}
              </p>
            </header>
            <form {...formProps} className={cn('grid px-4 py-5 sm:p-6', pad, !dense && 'md:p-8')}>
              {LocationPicker}
              {PersonPicker('grid-cols-1 sm:grid-cols-2')}
              {ServicePicker}
              {DateSection}
              {TimesSection}
              {DetailsSection}
              {SubmitSection}
            </form>
          </div>
          <div className="px-1">{Footer}</div>
        </main>
        {StickyBar}
      </div>
    );
  }

  return (
    <div
      className={cn('min-h-dvh bg-bg p-3 pb-28 sm:p-6 md:pb-10', !dense && 'md:p-10')}
      style={rootStyle}
      data-density={density}
    >
      <main id="main" className="mx-auto max-w-[1100px]">
        <div className="mb-6 px-1 sm:px-0">{Brand}</div>
        <div className="mb-6 max-w-[640px] px-1 sm:px-0">{Title}</div>
        <form
          {...formProps}
          className={cn(
            'grid rounded-[var(--radius-container)] border border-border bg-surface px-4 py-5 sm:p-6',
            pad,
            !dense && 'md:p-8',
          )}
        >
          {LocationPicker}
          {PersonPicker('grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')}
          {ServicePicker}
          {DateSection}
          {WeekSection}
          <div className="grid max-w-[640px] gap-6">
            {DetailsSection}
            {SubmitSection}
          </div>
        </form>
        <div className="px-1">{Footer}</div>
      </main>
      {StickyBar}
    </div>
  );
}

/** Country code + number, as one labelled control group. */
function PhoneInput({
  inputRef,
  dial,
  onDial,
  value,
  onChange,
}: {
  inputRef: React.Ref<HTMLInputElement>;
  dial: string;
  onDial: (code: string) => void;
  value: string;
  onChange: (v: string) => void;
}) {
  const typedPlus = value.trim().startsWith('+');
  return (
    <div className="flex gap-2">
      <select
        aria-label="Country code"
        value={dial}
        disabled={typedPlus}
        onChange={(e) => onDial(e.target.value)}
        className="h-11 w-[5.5rem] shrink-0 rounded-[var(--radius-control)] border border-border-strong bg-surface px-2 text-base text-ink disabled:opacity-50 sm:h-10 sm:text-sm"
      >
        {DIAL_CODES.map((d) => (
          <option key={d.code} value={d.code} label={d.code}>
            {d.label}
          </option>
        ))}
      </select>
      <Input
        ref={inputRef}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={value}
        onChange={(e) => {
          // Pasting a full "+91 …" number moves its code into the picker.
          const v = e.target.value;
          const split = splitPhone(v, dial);
          if (v.startsWith('+') && split.code !== dial && split.local) {
            onDial(split.code);
            onChange(split.local);
          } else onChange(v);
        }}
      />
    </div>
  );
}
