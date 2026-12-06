import { formatDuration } from '@udyamflow/tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { type TextInput as RNTextInput, type ScrollView, Switch, View } from 'react-native';
import { useToast } from '@/components/feedback';
import { Screen, ScreenHeader } from '@/components/screen';
import { SlotPicker } from '@/components/slot-picker';
import { Text } from '@/components/text';
import {
  Button,
  Card,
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
import { formatMoney, formatTime, zoneNote } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors } from '@/lib/theme';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';
import { type ContactErrors, validateContact } from '@/lib/validate';

// Staff booking: walk-ins and phone bookings. Confirmed straight away; a
// priced service is left "due" so it can be marked paid at the desk.
export default function NewBookingScreen() {
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ locationId?: string }>();
  const utils = trpc.useUtils();
  const scrollRef = useRef<ScrollView>(null);
  const detailsY = useRef(0);
  const phoneRef = useRef<RNTextInput>(null);
  const emailRef = useRef<RNTextInput>(null);
  const nameRef = useRef<RNTextInput>(null);

  const locations = trpc.location.list.useQuery();
  const resources = trpc.resource.list.useQuery();
  const services = trpc.service.list.useQuery();

  const sel = useBookingSelection({
    locations: locations.data ?? [],
    resources: resources.data ?? [],
    services: services.data ?? [],
    initialLocationId: params.locationId ?? null,
  });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<ContactErrors>({});

  const slotsQuery = trpc.booking.listSlotsForStaff.useQuery(
    {
      locationId: sel.location?.id ?? '',
      resourceId: sel.resource?.id ?? '',
      serviceId: sel.service?.id,
      date: sel.date,
    },
    { enabled: sel.ready },
  );

  const create = trpc.booking.createForStaff.useMutation({
    onSuccess: async (res) => {
      haptic.success();
      toast.success('Booking added');
      await utils.booking.invalidate();
      router.replace(`/bookings/${res.id}`);
    },
    onError: (err) => {
      haptic.warning();
      if (trpcErrorCode(err) === 'CONFLICT') {
        sel.clearSlot();
        void slotsQuery.refetch();
      }
    },
  });

  const header = <ScreenHeader back backHref="/bookings" backLabel="Back" title="New booking" />;

  const loading = locations.isLoading || resources.isLoading || services.isLoading;
  const loadError = locations.error ?? resources.error ?? services.error;

  if (loading) {
    return (
      <Screen header={header}>
        <SkeletonRows count={4} />
      </Screen>
    );
  }
  if (loadError) {
    return (
      <Screen header={header}>
        <ErrorState
          message={errorMessage(loadError)}
          retrying={locations.isFetching || resources.isFetching || services.isFetching}
          onRetry={() => {
            void locations.refetch();
            void resources.refetch();
            void services.refetch();
          }}
        />
      </Screen>
    );
  }
  if (!(locations.data ?? []).length || !(resources.data ?? []).length) {
    return (
      <Screen header={header}>
        <EmptyState
          title="Add who takes bookings first"
          body="Bookings are made with a person or place, like a doctor, a stylist or a court. Add your first one and you can book them right away."
          action={{
            label: 'Add who takes bookings',
            icon: 'user-plus',
            onPress: () => router.push({ pathname: '/setup/team', params: { from: 'dashboard' } }),
          }}
        />
      </Screen>
    );
  }

  function submit() {
    const found = validateContact({ name, phone, email }, { requireContact: false });
    setErrors(found);
    if (found.name) return nameRef.current?.focus();
    if (found.phone) return phoneRef.current?.focus();
    if (found.email) return emailRef.current?.focus();
    if (!sel.location || !sel.resource || !sel.slot) return;
    create.mutate({
      locationId: sel.location.id,
      resourceId: sel.resource.id,
      serviceId: sel.service?.id,
      customerName: name.trim(),
      customerPhone: phone.trim() || undefined,
      customerEmail: email.trim() || undefined,
      slotStart: sel.slot.start,
      notifyCustomer: notify,
    });
  }

  const zone = zoneNote(sel.timezone);
  const locationList = locations.data ?? [];

  return (
    <Screen header={header} scrollRef={scrollRef}>
      <Text className="text-sm text-ink-mute">
        For walk-ins and phone bookings. It's confirmed straight away; any price is marked due so
        you can take payment at the desk.
      </Text>

      {locationList.length > 1 ? (
        <>
          <SectionLabel>Location</SectionLabel>
          <ChipGroup label="Location">
            {locationList.map((l) => (
              <Chip
                key={l.id}
                label={l.name}
                selected={l.id === sel.location?.id}
                onPress={() => {
                  sel.pickLocation(l.id);
                  create.reset();
                }}
              />
            ))}
          </ChipGroup>
        </>
      ) : null}

      <SectionLabel>With</SectionLabel>
      {sel.resourcesHere.length === 0 ? (
        <Text className="text-sm text-ink-mute">No one takes bookings at this location yet.</Text>
      ) : (
        <ChipGroup label="With">
          {sel.resourcesHere.map((r) => (
            <Chip
              key={r.id}
              label={r.name}
              sub={r.title}
              selected={r.id === sel.resource?.id}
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
          <SectionLabel>Service</SectionLabel>
          <ChipGroup label="Service">
            {sel.eligibleServices.map((s) => (
              <Chip
                key={s.id}
                label={s.name}
                sub={`${formatDuration(s.durationMin)}, ${
                  s.priceCents > 0 ? formatMoney(s.priceCents, s.currency) : 'free'
                }`}
                selected={s.id === sel.service?.id}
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
        <Text className="text-sm text-ink-mute">Choose a service to see free times.</Text>
      ) : (
        <SlotPicker
          timezone={sel.timezone}
          date={sel.date}
          days={BOOKABLE_DAYS}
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
            // Bring the customer form into view once a time is picked.
            setTimeout(
              () => scrollRef.current?.scrollTo({ y: detailsY.current, animated: true }),
              50,
            );
          }}
        />
      )}

      <View onLayout={(e) => (detailsY.current = e.nativeEvent.layout.y)}>
        <SectionLabel>Customer</SectionLabel>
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
            placeholder="Full name"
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
            optional
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              if (errors.phone) setErrors((e) => ({ ...e, phone: undefined }));
            }}
            error={errors.phone}
            hint="For reminders on WhatsApp or SMS."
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
            optional
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              if (errors.email) setErrors((e) => ({ ...e, email: undefined }));
            }}
            error={errors.email}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </View>

        <View className="mt-5">
          <Card>
            <View className="flex-row items-center gap-3">
              <View className="flex-1">
                <Text className="text-base text-ink">Send the customer a confirmation</Text>
                <Text className="text-sm text-ink-mute mt-0.5">
                  By email, and SMS or WhatsApp if they're turned on for your business.
                </Text>
              </View>
              <Switch
                value={notify}
                onValueChange={setNotify}
                trackColor={{ true: colors.ink, false: colors.border }}
                accessibilityLabel="Send the customer a confirmation"
              />
            </View>
          </Card>
        </View>
      </View>

      {create.error ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(create.error)}</Notice>
        </View>
      ) : null}

      <View className="mt-6">
        <Button
          tone="primary"
          label={
            sel.slot ? `Book ${formatTime(sel.slot.start, sel.timezone)}` : 'Pick a time first'
          }
          busy={create.isPending}
          busyLabel="Booking…"
          disabled={!sel.slot || !sel.ready}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}
