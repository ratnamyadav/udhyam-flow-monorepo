import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { type Slot, SlotPicker } from '@/components/slot-picker';
import { Button, Chip, SectionLabel } from '@/components/ui';
import { formatDateTime, formatTime, todayInTimeZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';

// Moves a confirmed booking to another free time (optionally with someone
// else at the same location). The booking keeps its length and payment.
export default function RescheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const utils = trpc.useUtils();
  const booking = trpc.booking.get.useQuery({ id }, { enabled: !!id });
  const resources = trpc.resource.list.useQuery();

  const [resourceId, setResourceId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notify, setNotify] = useState(true);

  const b = booking.data;
  const tz = b?.timezone;
  const durationMin = b ? Math.round((+new Date(b.slotEnd) - +new Date(b.slotStart)) / 60_000) : 0;
  const here = (resources.data ?? []).filter((r) => r.locationId === b?.locationId);
  const target = resourceId ?? b?.resourceId ?? '';
  const effectiveDate = date ?? todayInTimeZone(tz);

  const slots = trpc.booking.listSlotsForStaff.useQuery(
    {
      locationId: b?.locationId ?? '',
      resourceId: target,
      date: effectiveDate,
      excludeBookingId: b?.id,
      durationMin,
    },
    { enabled: !!b && !!target && durationMin > 0 },
  );

  const move = trpc.booking.reschedule.useMutation({
    onSuccess: async () => {
      haptic.success();
      await utils.booking.invalidate();
      router.back();
    },
    onError: (err) => {
      haptic.warning();
      if (trpcErrorCode(err) === 'CONFLICT') {
        setSlot(null);
        void slots.refetch();
      }
    },
  });

  if (booking.isLoading) {
    return (
      <View className="flex-1 bg-bg items-center justify-center">
        <Text className="text-sm text-ink-mute">Loading…</Text>
      </View>
    );
  }
  if (!b) {
    return (
      <View className="flex-1 bg-bg items-center justify-center px-6">
        <Text className="text-sm text-ink-mute text-center">
          {booking.error ? errorMessage(booking.error) : 'Booking not found.'}
        </Text>
      </View>
    );
  }
  if (b.status !== 'confirmed') {
    return (
      <View className="flex-1 bg-bg items-center justify-center px-6">
        <Text className="text-sm text-ink-mute text-center">
          Only confirmed bookings can be moved.
        </Text>
      </View>
    );
  }

  const isCurrent = (s: Slot) =>
    s.start === new Date(b.slotStart).toISOString() && target === b.resourceId;

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerClassName="px-6 pt-2 pb-16">
      <ResponsiveContent>
        <Text className="text-2xl font-semibold text-ink">{b.customerName}</Text>
        <Text className="text-sm text-ink-mute mt-1">
          Now: {formatDateTime(b.slotStart, tz)}–{formatTime(b.slotEnd, tz)} · {b.resourceName}
        </Text>

        {here.length > 1 ? (
          <>
            <SectionLabel>With</SectionLabel>
            <View className="flex-row flex-wrap gap-2">
              {here.map((r) => (
                <Chip
                  key={r.id}
                  label={r.name}
                  sub={r.title ?? undefined}
                  on={r.id === target}
                  onPress={() => {
                    setResourceId(r.id);
                    setSlot(null);
                    move.reset();
                  }}
                />
              ))}
            </View>
          </>
        ) : null}

        <SectionLabel>{`New time · ${durationMin} min${tz ? ` · ${tz}` : ''}`}</SectionLabel>
        <SlotPicker
          timezone={tz}
          date={effectiveDate}
          onDate={(d) => {
            setDate(d);
            setSlot(null);
            move.reset();
          }}
          slots={(slots.data?.slots ?? []).filter((s) => !isCurrent(s))}
          loading={slots.isLoading}
          error={slots.error ? errorMessage(slots.error) : null}
          selected={slot?.start ?? null}
          onSelect={(s) => {
            setSlot(s);
            move.reset();
          }}
        />

        <View className="flex-row items-center justify-between mt-6 bg-surface border border-border rounded-xl px-4 py-3">
          <View className="flex-1 pr-3">
            <Text className="text-sm text-ink">Tell the customer the new time</Text>
            <Text className="text-xs text-ink-mute mt-0.5">
              They also get a fresh reminder before the appointment.
            </Text>
          </View>
          <Switch
            value={notify}
            onValueChange={setNotify}
            accessibilityLabel="Tell the customer the new time"
          />
        </View>

        {move.error ? (
          <Text className="text-sm text-danger mt-4">{errorMessage(move.error)}</Text>
        ) : null}

        <View className="mt-6">
          <Button
            tone="primary"
            label={slot ? `Move to ${slot.displayTime}` : 'Pick a new time'}
            busy={move.isPending}
            disabled={!slot}
            onPress={() => {
              if (!slot) return;
              move.mutate({
                id: b.id,
                slotStart: slot.start,
                resourceId: target !== b.resourceId ? target : undefined,
                notifyCustomer: notify,
              });
            }}
          />
        </View>
      </ResponsiveContent>
    </ScrollView>
  );
}
