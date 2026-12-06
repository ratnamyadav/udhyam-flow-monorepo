import { formatDuration } from '@udyamflow/tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useRef, useState } from 'react';
import { type TextInput as RNTextInput, type ScrollView, View } from 'react-native';
import { Screen, ScreenHeader } from '@/components/screen';
import { SlotPicker } from '@/components/slot-picker';
import { Text } from '@/components/text';
import {
  Button,
  Chip,
  ChipGroup,
  EmptyState,
  ErrorState,
  Notice,
  SectionLabel,
  SkeletonRows,
  TextField,
} from '@/components/ui';
import { BOOKABLE_DAYS, useBookingSelection } from '@/lib/booking-selection';
import { BrandHeader, useTenantBranding } from '@/lib/branding';
import { LEGAL_URLS } from '@/lib/env';
import { addDays, calendarDateLabel, formatMoney, formatTime, zoneNote } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';
import { type ContactErrors, validateContact } from '@/lib/validate';

// Per-business booking page: location / person / service / date pickers, a
// slot grid, the customer form and a sticky summary with the one action.
// Calls the same public procedures as the web flow; paid services continue to
// the hosted checkout from the confirmation screen.

// How many days of availability to ask for at once (server max is 42).
const AVAILABILITY_WINDOW = 28;

export default function BookTenantScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    orgSlug: string;
    membership?: string;
    source?: string;
    utm_source?: string;
  }>();
  const { orgSlug, membership: membershipId } = params;
  // Booking-link attribution (?source=instagram); the server sanitizes it.
  const source = (params.source || params.utm_source || '').slice(0, 200) || undefined;

  const benefit = trpc.membership.benefit.useQuery(
    { orgSlug, subscriptionId: membershipId ?? '' },
    { enabled: !!membershipId },
  );
  const locations = trpc.location.listForTenant.useQuery({ orgSlug });
  const resources = trpc.resource.listForTenant.useQuery({ orgSlug });
  const services = trpc.service.listForTenant.useQuery({ orgSlug });
  const brand = useTenantBranding(orgSlug);
  const { branding, colors } = brand;

  const sel = useBookingSelection({
    locations: locations.data ?? [],
    resources: resources.data ?? [],
    services: services.data ?? [],
    preferLocationsWithResources: true,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<ContactErrors>({});
  const scrollRef = useRef<ScrollView>(null);
  const detailsY = useRef(0);
  const nameRef = useRef<RNTextInput>(null);
  const phoneRef = useRef<RNTextInput>(null);
  const emailRef = useRef<RNTextInput>(null);

  const slotsQuery = trpc.booking.listSlots.useQuery(
    {
      orgSlug,
      locationId: sel.location?.id ?? '',
      resourceId: sel.resource?.id ?? '',
      serviceId: sel.service?.id,
      date: sel.date,
    },
    { enabled: sel.ready },
  );
  const timezone = slotsQuery.data?.timezone ?? sel.timezone;

  // Free-time counts for a window of days around what's on screen, so full
  // days are greyed out and month jumps land on a day with times.
  const [windowStart, setWindowStart] = useState<string | null>(null);
  const anchor =
    windowStart && sel.date >= windowStart && sel.date < addDays(windowStart, AVAILABILITY_WINDOW)
      ? windowStart
      : sel.date;
  const availableDays = trpc.booking.availableDays.useQuery(
    {
      orgSlug,
      locationId: sel.location?.id ?? '',
      resourceId: sel.resource?.id ?? '',
      serviceId: sel.service?.id,
      from: anchor,
      days: AVAILABILITY_WINDOW,
    },
    { enabled: sel.ready, placeholderData: (prev) => prev },
  );
  // Whether a priced service is paid online (a gateway is set up for its
  // currency) or at the visit — the button must say which.
  const serviceCurrency = sel.service?.currency;
  const onlinePayment = trpc.booking.onlinePayment.useQuery(
    { currencies: serviceCurrency ? [serviceCurrency] : [] },
    { enabled: !!serviceCurrency, staleTime: 5 * 60_000 },
  );
  const paysOnline = serviceCurrency
    ? (onlinePayment.data?.[serviceCurrency.toUpperCase()] ?? true)
    : false;
  const availability = useMemo(
    () => new Map((availableDays.data?.days ?? []).map((d) => [d.date, d.count])),
    [availableDays.data],
  );

  const create = trpc.booking.create.useMutation({
    onSuccess: (res) => {
      haptic.success();
      // Paid bookings continue to checkout from the confirmation screen, so
      // the gateway's return (and the Back button) always lands there.
      router.replace({
        pathname: '/book/[orgSlug]/confirmation',
        params: {
          orgSlug,
          booking: res.id,
          ref: res.referenceCode,
          ...(res.requiresPayment ? { pay: '1' } : {}),
        },
      });
    },
    onError: (err) => {
      haptic.warning();
      if (trpcErrorCode(err) === 'CONFLICT') {
        // Someone else took the slot — refresh availability.
        sel.clearSlot();
        void slotsQuery.refetch();
      }
    },
  });

  const header = (
    <ScreenHeader
      back
      backHref="/book"
      backLabel="Back"
      title={branding?.name ?? 'Book an appointment'}
    />
  );

  // --- Loading / not found / not taking bookings ------------------------------
  if (resources.isLoading || locations.isLoading || services.isLoading || brand.isLoading) {
    return (
      <Screen header={header}>
        <SkeletonRows count={4} />
      </Screen>
    );
  }
  if (trpcErrorCode(brand.error) === 'NOT_FOUND') {
    return (
      <Screen header={header}>
        <EmptyState
          title="We couldn't find that business"
          body="Check the booking link they sent you. It looks like udyamflow.com/book/their-name."
          action={{ label: 'Try another link', onPress: () => router.replace('/book') }}
        />
      </Screen>
    );
  }
  const loadError = resources.error ?? locations.error ?? services.error;
  if (loadError) {
    return (
      <Screen header={header}>
        <ErrorState
          message={errorMessage(loadError)}
          onRetry={() => {
            void resources.refetch();
            void locations.refetch();
            void services.refetch();
          }}
        />
      </Screen>
    );
  }
  if ((resources.data ?? []).length === 0) {
    return (
      <Screen header={header}>
        {branding ? (
          <View className="mb-5">
            <BrandHeader branding={branding} colors={colors} />
          </View>
        ) : null}
        <EmptyState
          title="Not taking online bookings yet"
          body={`${branding?.name ?? 'This business'} hasn't opened online booking. Contact them directly to book.`}
        />
      </Screen>
    );
  }

  const price =
    membershipId && benefit.data
      ? null
      : sel.service && sel.service.priceCents > 0
        ? formatMoney(sel.service.priceCents, sel.service.currency)
        : null;
  const busy = create.isPending;
  const zone = zoneNote(timezone);

  function submit() {
    if (!sel.location || !sel.resource || !sel.slot) return;
    const found = validateContact({ name, phone, email });
    setErrors(found);
    if (found.name || found.phone || found.email) {
      haptic.warning();
      scrollRef.current?.scrollTo({ y: detailsY.current, animated: true });
      if (found.name) nameRef.current?.focus();
      else if (found.phone) phoneRef.current?.focus();
      else emailRef.current?.focus();
      return;
    }
    create.mutate({
      orgSlug,
      resourceId: sel.resource.id,
      locationId: sel.location.id,
      serviceId: sel.service?.id,
      membershipId,
      customerName: name.trim(),
      customerEmail: email.trim() || undefined,
      customerPhone: phone.trim() || undefined,
      slotStart: sel.slot.start,
      source,
    });
  }

  const ctaLabel = !sel.slot
    ? 'Pick a time'
    : price && paysOnline
      ? `Continue to pay ${price}`
      : membershipId && benefit.data
        ? 'Confirm booking (uses 1 session)'
        : 'Confirm booking';

  const footer = (
    <View className="gap-2">
      {sel.slot ? (
        <Text className="text-sm text-ink-mute text-center" accessibilityLiveRegion="polite">
          {[
            `${calendarDateLabel(sel.date)}, ${formatTime(sel.slot.start, timezone)}`,
            sel.service?.name,
            price && !paysOnline ? `${price}, pay at ${branding?.name ?? 'the visit'}` : price,
          ]
            .filter(Boolean)
            .join(', ')}
        </Text>
      ) : null}
      <Button
        tone="primary"
        tenant={colors}
        label={ctaLabel}
        busy={busy}
        busyLabel="Booking…"
        disabled={!sel.slot || (!!membershipId && !benefit.data)}
        onPress={submit}
      />
    </View>
  );

  return (
    <Screen header={header} footer={footer} scrollRef={scrollRef}>
      {branding ? <BrandHeader branding={branding} colors={colors} /> : null}
      <Text
        accessibilityRole="header"
        className="text-2xl font-display font-semibold text-ink mt-4"
      >
        {branding?.bookingHeadline?.trim() || 'Book an appointment'}
      </Text>
      {branding?.bookingIntro?.trim() ? (
        <Text className="text-base text-ink-mute mt-1">{branding.bookingIntro.trim()}</Text>
      ) : null}

      {(locations.data ?? []).length > 1 ? (
        <>
          <SectionLabel>Where</SectionLabel>
          <ChipGroup label="Where">
            {(locations.data ?? []).map((l) => (
              <Chip
                key={l.id}
                tenant={colors}
                selected={l.id === sel.location?.id}
                label={l.name}
                sub={l.address}
                onPress={() => {
                  sel.pickLocation(l.id);
                  create.reset();
                }}
              />
            ))}
          </ChipGroup>
        </>
      ) : null}

      <SectionLabel>Who do you want to see?</SectionLabel>
      {sel.resourcesHere.length === 0 ? (
        <Text className="text-sm text-ink-mute">No one takes bookings at this location yet.</Text>
      ) : (
        <ChipGroup label="Who do you want to see?">
          {sel.resourcesHere.map((r) => (
            <Chip
              key={r.id}
              tenant={colors}
              selected={r.id === sel.resource?.id}
              label={r.name}
              sub={r.title}
              onPress={() => {
                sel.pickResource(r.id);
                create.reset();
              }}
            />
          ))}
        </ChipGroup>
      )}

      {sel.serviceRequired ? (
        <>
          <SectionLabel>What for?</SectionLabel>
          <ChipGroup label="What for?">
            {sel.eligibleServices.map((s) => (
              <Chip
                key={s.id}
                tenant={colors}
                selected={s.id === sel.service?.id}
                label={s.name}
                sub={[
                  formatDuration(s.durationMin),
                  s.priceCents > 0 ? formatMoney(s.priceCents, s.currency) : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                onPress={() => {
                  sel.pickService(s.id);
                  create.reset();
                }}
              />
            ))}
          </ChipGroup>
        </>
      ) : null}

      <SectionLabel>{zone ? `When (${zone})` : 'When'}</SectionLabel>
      {!sel.ready ? (
        <Text className="text-sm text-ink-mute py-2">
          Choose what you're booking to see free times.
        </Text>
      ) : (
        <SlotPicker
          tenant={colors}
          timezone={timezone}
          date={sel.date}
          days={BOOKABLE_DAYS}
          availability={availability}
          onVisibleStart={setWindowStart}
          onDate={(d) => {
            sel.pickDate(d);
            create.reset();
          }}
          slots={slotsQuery.data?.slots ?? []}
          loading={slotsQuery.isLoading}
          error={slotsQuery.error ? errorMessage(slotsQuery.error) : null}
          onRetry={() => void slotsQuery.refetch()}
          emptyText="No free times on this day. Try another date or person."
          selected={sel.slot?.start ?? null}
          onSelect={(s) => {
            sel.pickSlot(s);
            create.reset();
            // Bring the details form into view once a time is picked.
            setTimeout(
              () => scrollRef.current?.scrollTo({ y: detailsY.current, animated: true }),
              50,
            );
          }}
        />
      )}

      {membershipId ? (
        <View className="mt-6">
          <Notice tone={benefit.data ? 'success' : 'warning'}>
            {benefit.data
              ? `${benefit.data.planName}: ${
                  benefit.data.remaining == null ? 'unlimited' : benefit.data.remaining
                } sessions left. This booking uses one.`
              : 'No paid membership sessions are available.'}
          </Notice>
        </View>
      ) : null}

      <View onLayout={(e) => (detailsY.current = e.nativeEvent.layout.y)}>
        <SectionLabel>Your details</SectionLabel>
      </View>
      <View className="gap-4">
        <TextField
          ref={nameRef}
          label="Name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
          }}
          error={errors.name}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        <TextField
          ref={phoneRef}
          label="Phone"
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            if (errors.phone) setErrors((e) => ({ ...e, phone: undefined }));
          }}
          error={errors.phone}
          hint="For your confirmation and reminders on WhatsApp or SMS."
          autoComplete="tel"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
        <TextField
          ref={emailRef}
          label="Email"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (errors.email) setErrors((e) => ({ ...e, email: undefined }));
          }}
          error={errors.email}
          hint="A phone number or an email is enough."
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="done"
          onSubmitEditing={submit}
        />
      </View>

      {create.error ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(create.error)}</Notice>
        </View>
      ) : null}

      <Text className="text-sm text-ink-mute text-center mt-6">
        Your details go to {branding?.name ?? 'the business'} to manage this booking, as described
        in our{' '}
        <Text
          className="text-ink underline"
          accessibilityRole="link"
          onPress={() => void WebBrowser.openBrowserAsync(LEGAL_URLS.privacy)}
        >
          Privacy Policy
        </Text>
        .
      </Text>
    </Screen>
  );
}
