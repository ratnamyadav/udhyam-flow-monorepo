import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { type Slot, SlotPicker } from '@/components/slot-picker';
import { Button, Chip, Field, SectionLabel } from '@/components/ui';
import { formatMoney, todayInTimeZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';

// Staff booking: walk-ins and phone bookings. Confirmed straight away; a
// priced service is left "due" so it can be marked paid at the desk.
export default function NewBookingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ locationId?: string }>();
  const utils = trpc.useUtils();
  const scrollRef = useRef<ScrollView>(null);
  const detailsY = useRef(0);

  const locations = trpc.location.list.useQuery();
  const resources = trpc.resource.list.useQuery();
  const services = trpc.service.list.useQuery();

  const [locationId, setLocationId] = useState<string | null>(params.locationId ?? null);
  const [resourceId, setResourceId] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notify, setNotify] = useState(true);

  const locationList = locations.data ?? [];
  const location = locationList.find((l) => l.id === locationId) ?? locationList[0];
  const resourcesHere = (resources.data ?? []).filter((r) => r.locationId === location?.id);
  const resource = resourcesHere.find((r) => r.id === resourceId) ?? resourcesHere[0];
  const eligible = (services.data ?? []).filter(
    (s) => !resource || s.resourceIds.length === 0 || s.resourceIds.includes(resource.id),
  );
  const serviceRequired = eligible.length > 0;
  const service =
    eligible.find((s) => s.id === serviceId) ?? (eligible.length === 1 ? eligible[0] : undefined);
  const timezone = location?.timezone;
  const effectiveDate = date ?? todayInTimeZone(timezone);

  const slotsQuery = trpc.booking.listSlotsForStaff.useQuery(
    {
      locationId: location?.id ?? '',
      resourceId: resource?.id ?? '',
      serviceId: service?.id,
      date: effectiveDate,
    },
    { enabled: !!location && !!resource && (!serviceRequired || !!service) },
  );

  const create = trpc.booking.createForStaff.useMutation({
    onSuccess: async (res) => {
      haptic.success();
      await utils.booking.invalidate();
      router.replace(`/bookings/${res.id}`);
    },
    onError: (err) => {
      haptic.warning();
      if (trpcErrorCode(err) === 'CONFLICT') {
        setSlot(null);
        void slotsQuery.refetch();
      }
    },
  });

  function resetSlot() {
    setSlot(null);
    create.reset();
  }

  const contactOk = !email.trim() || /^\S+@\S+\.\S+$/.test(email.trim());
  const canSave =
    !!location &&
    !!resource &&
    !!slot &&
    name.trim().length >= 2 &&
    (!serviceRequired || !!service) &&
    contactOk &&
    !create.isPending;

  if (locations.isLoading || resources.isLoading || services.isLoading) {
    return (
      <View className="flex-1 bg-bg items-center justify-center">
        <Text className="text-sm text-ink-mute">Loading…</Text>
      </View>
    );
  }
  if (!locationList.length || !(resources.data ?? []).length) {
    return (
      <View className="flex-1 bg-bg items-center justify-center px-8">
        <Text className="text-base text-ink text-center">
          Add a location and the people or rooms you book on the web first (Settings → Locations,
          Resources).
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-bg"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerClassName="px-6 pt-2 pb-16"
        keyboardShouldPersistTaps="handled"
      >
        <ResponsiveContent>
          <Text className="text-sm text-ink-mute leading-relaxed">
            For walk-ins and phone bookings. It is confirmed straight away; any price is marked due
            so you can take payment at the desk.
          </Text>

          {locationList.length > 1 ? (
            <>
              <SectionLabel>Location</SectionLabel>
              <View className="flex-row flex-wrap gap-2">
                {locationList.map((l) => (
                  <Chip
                    key={l.id}
                    label={l.name}
                    on={l.id === location?.id}
                    onPress={() => {
                      setLocationId(l.id);
                      setResourceId(null);
                      setServiceId(null);
                      setDate(null);
                      resetSlot();
                    }}
                  />
                ))}
              </View>
            </>
          ) : null}

          <SectionLabel>With</SectionLabel>
          {resourcesHere.length === 0 ? (
            <Text className="text-sm text-ink-mute">No one is bookable at this location yet.</Text>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {resourcesHere.map((r) => (
                <Chip
                  key={r.id}
                  label={r.name}
                  sub={r.title ?? undefined}
                  on={r.id === resource?.id}
                  onPress={() => {
                    setResourceId(r.id);
                    resetSlot();
                  }}
                />
              ))}
            </View>
          )}

          {serviceRequired ? (
            <>
              <SectionLabel>Service</SectionLabel>
              <View className="flex-row flex-wrap gap-2">
                {eligible.map((s) => (
                  <Chip
                    key={s.id}
                    label={`${s.name} · ${s.durationMin} min`}
                    sub={s.priceCents > 0 ? formatMoney(s.priceCents, s.currency) : 'Free'}
                    on={s.id === service?.id}
                    onPress={() => {
                      setServiceId(s.id);
                      resetSlot();
                    }}
                  />
                ))}
              </View>
            </>
          ) : null}

          <SectionLabel>{`When${timezone ? ` · ${timezone}` : ''}`}</SectionLabel>
          {serviceRequired && !service ? (
            <Text className="text-sm text-ink-mute">Choose a service to see free times.</Text>
          ) : (
            <SlotPicker
              timezone={timezone}
              date={effectiveDate}
              onDate={(d) => {
                setDate(d);
                resetSlot();
              }}
              slots={slotsQuery.data?.slots ?? []}
              loading={slotsQuery.isLoading}
              error={slotsQuery.error ? errorMessage(slotsQuery.error) : null}
              selected={slot?.start ?? null}
              onSelect={(s) => {
                setSlot(s);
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
            <View className="gap-3">
              <Field
                label="Name"
                value={name}
                onChangeText={setName}
                placeholder="Full name"
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
              />
              <Field
                label="Phone"
                value={phone}
                onChangeText={setPhone}
                placeholder="For reminders on WhatsApp / SMS"
                autoComplete="tel"
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
              />
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="optional"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                hint={contactOk ? undefined : 'Check the email address.'}
              />
            </View>

            <View className="flex-row items-center justify-between mt-5 bg-surface border border-border rounded-xl px-4 py-3">
              <View className="flex-1 pr-3">
                <Text className="text-sm text-ink">Send the customer a confirmation</Text>
                <Text className="text-xs text-ink-mute mt-0.5">
                  By email, and SMS / WhatsApp if they're turned on for your workspace.
                </Text>
              </View>
              <Switch
                value={notify}
                onValueChange={setNotify}
                accessibilityLabel="Send the customer a confirmation"
              />
            </View>
          </View>

          {create.error ? (
            <Text className="text-sm text-danger mt-4">{errorMessage(create.error)}</Text>
          ) : null}

          <View className="mt-6">
            <Button
              tone="primary"
              label={slot ? `Book ${slot.displayTime}` : 'Pick a time'}
              busy={create.isPending}
              disabled={!canSave}
              onPress={() => {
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
                });
              }}
            />
          </View>
        </ResponsiveContent>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
