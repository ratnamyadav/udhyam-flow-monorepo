import { formatDuration } from '@udyamflow/tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { useToast } from '@/components/feedback';
import { Screen, ScreenHeader } from '@/components/screen';
import { type Slot, SlotPicker } from '@/components/slot-picker';
import { Text } from '@/components/text';
import {
  Button,
  Card,
  Chip,
  ChipGroup,
  ErrorState,
  Notice,
  SectionLabel,
  SkeletonRows,
} from '@/components/ui';
import { BOOKABLE_DAYS, BOOKING_HORIZON_DAYS } from '@/lib/booking-selection';
import { addDays, formatDateTime, formatTime, todayInTimeZone, zoneNote } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors } from '@/lib/theme';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';

// Moves a confirmed booking to another free time (optionally with someone
// else at the same location). The booking keeps its length and payment.
export default function RescheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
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
  const today = todayInTimeZone(tz);
  const effectiveDate =
    date && date >= today && date <= addDays(today, BOOKING_HORIZON_DAYS) ? date : today;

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
      toast.success('Booking moved');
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

  const header = (
    <ScreenHeader back backHref="/bookings" backLabel="Back to booking" title="Reschedule" />
  );

  if (booking.isLoading) {
    return (
      <Screen header={header}>
        <SkeletonRows count={3} />
      </Screen>
    );
  }
  if (!b) {
    return (
      <Screen header={header}>
        <ErrorState
          message={errorMessage(booking.error, 'This booking could not be found.')}
          onRetry={() => void booking.refetch()}
          retrying={booking.isFetching}
        />
      </Screen>
    );
  }
  if (b.status !== 'confirmed') {
    return (
      <Screen header={header}>
        <Notice>Only confirmed bookings can be moved.</Notice>
      </Screen>
    );
  }

  const isCurrent = (s: Slot) =>
    s.start === new Date(b.slotStart).toISOString() && target === b.resourceId;
  const zone = zoneNote(tz);

  return (
    <Screen header={header}>
      <Text accessibilityRole="header" className="text-2xl font-display font-semibold text-ink">
        {b.customerName}
      </Text>
      <Text className="text-base text-ink-mute mt-0.5">
        Now {formatDateTime(b.slotStart, tz)} with {b.resourceName}
      </Text>

      {here.length > 1 ? (
        <>
          <SectionLabel>With</SectionLabel>
          <ChipGroup label="With">
            {here.map((r) => (
              <Chip
                key={r.id}
                label={r.name}
                sub={r.title}
                selected={r.id === target}
                onPress={() => {
                  setResourceId(r.id);
                  setSlot(null);
                  move.reset();
                }}
              />
            ))}
          </ChipGroup>
        </>
      ) : null}

      <SectionLabel>{`New time, ${formatDuration(durationMin)}${zone ? ` (${zone})` : ''}`}</SectionLabel>
      <SlotPicker
        timezone={tz}
        date={effectiveDate}
        days={BOOKABLE_DAYS}
        onDate={(d) => {
          setDate(d);
          setSlot(null);
          move.reset();
        }}
        slots={(slots.data?.slots ?? []).filter((s) => !isCurrent(s))}
        loading={slots.isLoading}
        error={slots.error ? errorMessage(slots.error) : null}
        onRetry={() => void slots.refetch()}
        selected={slot?.start ?? null}
        onSelect={(s) => {
          setSlot(s);
          move.reset();
        }}
      />

      <View className="mt-6">
        <Card>
          <View className="flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-base text-ink">Tell the customer the new time</Text>
              <Text className="text-sm text-ink-mute mt-0.5">
                They also get a fresh reminder before the appointment.
              </Text>
            </View>
            <Switch
              value={notify}
              onValueChange={setNotify}
              trackColor={{ true: colors.ink, false: colors.border }}
              accessibilityLabel="Tell the customer the new time"
            />
          </View>
        </Card>
      </View>

      {move.error ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(move.error)}</Notice>
        </View>
      ) : null}

      <View className="mt-6">
        <Button
          tone="primary"
          label={slot ? `Move to ${formatTime(slot.start, tz)}` : 'Pick a new time'}
          busy={move.isPending}
          busyLabel="Moving…"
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
    </Screen>
  );
}
