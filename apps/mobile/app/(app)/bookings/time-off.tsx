import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { DateStrip } from '@/components/date-strip';
import { confirm, useToast } from '@/components/feedback';
import { GUTTER, Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import {
  Button,
  Card,
  Chip,
  ChipGroup,
  ErrorState,
  IconButton,
  ListRow,
  Notice,
  SectionLabel,
  SkeletonRows,
  TextField,
} from '@/components/ui';
import {
  addDays,
  calendarDateLabel,
  formatDateTime,
  formatDay,
  formatTime,
  todayInTimeZone,
} from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors } from '@/lib/theme';
import { errorMessage, trpc } from '@/lib/trpc';

// Half-hour steps from 6 am to 11 pm, labelled in the device's time style.
const TIMES = Array.from({ length: 35 }, (_, i) => {
  const min = 6 * 60 + i * 30;
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
});
const timeLabel = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return formatTime(new Date(Date.UTC(2000, 0, 1, h ?? 0, m ?? 0)), 'UTC');
};
const PRESETS: { label: string; from: string; to: string }[] = [
  { label: 'Lunch', from: '13:00', to: '14:00' },
  { label: 'Morning', from: '08:00', to: '13:00' },
  { label: 'Afternoon', from: '13:00', to: '18:00' },
  { label: 'Evening', from: '17:00', to: '21:00' },
];

// Holidays, leave and breaks. Blocked time disappears from the booking page;
// bookings already inside it stay put and are listed so they can be moved.
export default function TimeOffScreen() {
  const toast = useToast();
  const utils = trpc.useUtils();
  const scrollRef = useRef<ScrollView>(null);
  const list = trpc.timeOff.list.useQuery();
  const resources = trpc.resource.list.useQuery();
  const locations = trpc.location.list.useQuery();
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    meta: { handlesNoOrganization: true },
  });
  // Closing a whole location is for owners and admins (the server enforces it).
  const isAdmin = membership.data?.role === 'owner' || membership.data?.role === 'admin';

  // "loc:<id>" = everyone at a location, "res:<id>" = one person or place.
  const options = [
    ...(isAdmin ? (locations.data ?? []) : []).map((l) => ({
      value: `loc:${l.id}`,
      label: (locations.data?.length ?? 0) > 1 ? `Everyone at ${l.name}` : 'Everyone',
      timezone: l.timezone,
    })),
    ...(resources.data ?? []).map((r) => ({
      value: `res:${r.id}`,
      label: r.name,
      timezone: locations.data?.find((l) => l.id === r.locationId)?.timezone,
    })),
  ];
  const [who, setWho] = useState<string | null>(null);
  const selected = options.find((o) => o.value === who) ?? options[0];
  const [startDate, setStartDate] = useState<string | null>(null);
  const [days, setDays] = useState(1);
  const [partDay, setPartDay] = useState(false);
  const [from, setFrom] = useState('13:00');
  const [to, setTo] = useState('14:00');
  const [reason, setReason] = useState('');
  const [justAdded, setJustAdded] = useState<string | null>(null);

  const start = startDate ?? todayInTimeZone(selected?.timezone);
  const add = trpc.timeOff.add.useMutation({
    onSuccess: async (res) => {
      haptic.success();
      setReason('');
      setJustAdded(res.id);
      await Promise.all([utils.timeOff.list.invalidate(), utils.booking.invalidate()]);
      // Show the new entry at the top of the list, and say it out loud.
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      toast.success(`Time off added for ${selected?.label ?? 'your team'}`);
      if (res.conflicts.length) {
        Alert.alert(
          `${res.conflicts.length} booking${res.conflicts.length > 1 ? 's are' : ' is'} in this time`,
          `${res.conflicts
            .map((c) => `${c.customerName}, ${formatDateTime(c.slotStart, res.timezone)}`)
            .join('\n')}\n\nMove or cancel them from Bookings.`,
        );
      }
    },
    onError: () => haptic.warning(),
  });
  const remove = trpc.timeOff.remove.useMutation({
    onSuccess: async () => {
      await utils.timeOff.list.invalidate();
      toast.success('Time off removed');
    },
  });

  const timesOk = !partDay || from < to;

  function submit() {
    if (!selected || !timesOk) return;
    const [kind, id] = selected.value.split(':');
    add.mutate({
      locationId: kind === 'loc' ? id : undefined,
      resourceId: kind === 'res' ? id : undefined,
      startDate: start,
      endDate: partDay ? undefined : addDays(start, days - 1),
      startTime: partDay ? from : undefined,
      endTime: partDay ? to : undefined,
      reason: reason.trim() || undefined,
    });
  }

  async function confirmRemove(id: string, name: string) {
    const ok = await confirm({
      title: 'Remove this time off?',
      message: `${name} becomes bookable again for that time.`,
      confirmLabel: 'Remove time off',
      cancelLabel: 'Keep it',
      destructive: true,
    });
    if (ok) remove.mutate({ id });
  }

  return (
    <Screen
      width="form"
      scrollRef={scrollRef}
      header={
        <ScreenHeader back backHref="/bookings" backLabel="Back to bookings" title="Time off" />
      }
    >
      <Text className="text-sm text-ink-mute">
        Blocked time disappears from your booking page. Bookings already in that time stay put.
      </Text>

      <SectionLabel>Coming up</SectionLabel>
      {list.isLoading ? (
        <SkeletonRows count={2} />
      ) : list.error ? (
        <ErrorState
          message={errorMessage(list.error)}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : !list.data?.length ? (
        <Card>
          <Text className="text-sm text-ink-mute">Nothing blocked yet.</Text>
        </Card>
      ) : (
        <Card padded={false}>
          {list.data.map((t, i) => {
            const name = t.resourceName ?? `Everyone at ${t.locationName}`;
            const canRemove = !!t.resourceId || isAdmin;
            const isNew = t.id === justAdded;
            return (
              <View key={t.id} className={isNew ? 'bg-success-soft' : undefined}>
                <ListRow
                  divider={i > 0}
                  title={name}
                  subtitle={`${formatSpan(t.startsAt, t.endsAt, t.timezone)}${t.reason ? `, ${t.reason}` : ''}`}
                  meta={isNew ? 'Just added' : null}
                  chevron={false}
                  right={
                    canRemove ? (
                      <IconButton
                        icon="trash-2"
                        label={`Remove time off for ${name}`}
                        color={colors.danger}
                        disabled={remove.isPending}
                        onPress={() => void confirmRemove(t.id, name)}
                      />
                    ) : null
                  }
                />
              </View>
            );
          })}
        </Card>
      )}
      {remove.error ? (
        <View className="mt-2">
          <Notice tone="danger">{errorMessage(remove.error)}</Notice>
        </View>
      ) : null}

      <Text accessibilityRole="header" className="text-xl font-display font-semibold text-ink mt-9">
        Block time
      </Text>

      <SectionLabel>Who</SectionLabel>
      <ChipGroup label="Who">
        {options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={o.value === selected?.value}
            onPress={() => setWho(o.value)}
          />
        ))}
      </ChipGroup>

      <SectionLabel>From</SectionLabel>
      <DateStrip timezone={selected?.timezone} value={start} onChange={setStartDate} days={91} />

      <SectionLabel>How long</SectionLabel>
      <ChipGroup label="How long">
        <Chip label="Whole days" selected={!partDay} onPress={() => setPartDay(false)} />
        <Chip label="Part of the day" selected={partDay} onPress={() => setPartDay(true)} />
      </ChipGroup>
      {partDay ? (
        <View className="mt-4 gap-4">
          <ChipGroup label="Quick picks">
            {PRESETS.map((p) => (
              <Chip
                key={p.label}
                label={p.label}
                sub={`${timeLabel(p.from)} – ${timeLabel(p.to)}`}
                selected={from === p.from && to === p.to}
                onPress={() => {
                  haptic.tap();
                  setFrom(p.from);
                  setTo(p.to);
                }}
              />
            ))}
          </ChipGroup>
          <TimeRow label="Starts" value={from} onChange={setFrom} />
          <TimeRow label="Ends" value={to} onChange={setTo} />
        </View>
      ) : (
        <View className="flex-row items-center gap-3 mt-3">
          <IconButton
            icon="minus"
            label="One day fewer"
            disabled={days <= 1}
            onPress={() => setDays((d) => Math.max(1, d - 1))}
          />
          <Text className="text-base text-ink flex-1 text-center" accessibilityLiveRegion="polite">
            {days} day{days > 1 ? 's' : ''}
            {days > 1 ? `, until ${calendarDateLabel(addDays(start, days - 1))}` : ''}
          </Text>
          <IconButton
            icon="plus"
            label="One more day"
            disabled={days >= 60}
            onPress={() => setDays((d) => Math.min(60, d + 1))}
          />
        </View>
      )}

      <View className="mt-6">
        <TextField
          label="Reason"
          optional
          value={reason}
          onChangeText={setReason}
          placeholder="Diwali, leave, lunch…"
          maxLength={200}
          returnKeyType="done"
          onSubmitEditing={submit}
        />
      </View>

      {!timesOk ? (
        <View className="mt-4">
          <Notice tone="warning">The end time has to be after the start time.</Notice>
        </View>
      ) : null}
      {add.error ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(add.error)}</Notice>
        </View>
      ) : null}
      <View className="mt-6">
        <Button
          tone="primary"
          label="Block time"
          busy={add.isPending}
          busyLabel="Blocking…"
          disabled={!selected || !timesOk}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}

function TimeRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View>
      <Text className="text-sm font-medium text-ink mb-1.5">
        {label}: <Text className="font-semibold">{timeLabel(value)}</Text>
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -GUTTER }}
        contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 8 }}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {TIMES.map((t) => (
          <Chip key={t} label={timeLabel(t)} selected={t === value} onPress={() => onChange(t)} />
        ))}
      </ScrollView>
    </View>
  );
}

// Whole days are stored midnight → midnight; show them as dates.
function formatSpan(start: Date, end: Date, tz: string) {
  const hm = (d: Date) =>
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: tz,
    }).format(d);
  const midnight = (d: Date) => /^(00|24):00$/.test(hm(d));
  if (midnight(start) && midnight(end)) {
    const first = formatDay(start, tz);
    const last = formatDay(new Date(end.getTime() - 1), tz);
    return first === last ? `${first}, all day` : `${first} – ${last}`;
  }
  const sameDay = formatDay(start, tz) === formatDay(end, tz);
  return `${formatDateTime(start, tz)} – ${sameDay ? formatTime(end, tz) : formatDateTime(end, tz)}`;
}
