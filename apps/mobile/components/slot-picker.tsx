import { View } from 'react-native';
import { DateStrip } from '@/components/date-strip';
import { Text } from '@/components/text';
import { Chip, ErrorState, Skeleton } from '@/components/ui';
import type { BrandColors } from '@/lib/branding';
import { calendarDateLabel, formatTime } from '@/lib/format';
import { haptic } from '@/lib/haptics';

export type Slot = { start: string; end: string; displayTime: string };

/** Free times for one day as ≥44pt radio chips, formatted in the location's zone. */
export function SlotGrid({
  slots,
  timezone,
  date,
  selected,
  onSelect,
  loading,
  error,
  onRetry,
  emptyText = 'No free times on this day. Try another date.',
  tenant,
}: {
  slots: Slot[];
  timezone: string | undefined;
  date: string;
  selected: string | null;
  onSelect: (slot: Slot) => void;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyText?: string;
  tenant?: BrandColors;
}) {
  if (loading) {
    return (
      <View className="flex-row flex-wrap gap-2" accessibilityLabel="Loading times">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="w-[88px] h-11" />
        ))}
      </View>
    );
  }
  if (error)
    return <ErrorState title="Couldn't load free times" message={error} onRetry={onRetry} />;
  if (slots.length === 0) return <Text className="text-sm text-ink-mute py-2">{emptyText}</Text>;
  const day = calendarDateLabel(date);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={`Times on ${day}`}
      className="flex-row flex-wrap gap-2"
    >
      {slots.map((s) => {
        const label = formatTime(s.start, timezone);
        return (
          <View key={s.start} style={{ minWidth: 88 }}>
            <Chip
              label={label}
              accessibilityLabel={`${day} at ${label}`}
              selected={selected === s.start}
              tenant={tenant}
              onPress={() => {
                haptic.tap();
                onSelect(s);
              }}
            />
          </View>
        );
      })}
    </View>
  );
}

/** Date strip + slot grid. The caller owns the queries; this renders and reports picks. */
export function SlotPicker({
  timezone,
  date,
  onDate,
  days,
  availability,
  onVisibleStart,
  ...grid
}: {
  timezone: string | undefined;
  date: string;
  onDate: (date: string) => void;
  days?: number;
  availability?: Map<string, number>;
  onVisibleStart?: (date: string) => void;
} & Omit<Parameters<typeof SlotGrid>[0], 'date' | 'timezone'>) {
  return (
    <View>
      <DateStrip
        timezone={timezone}
        value={date}
        onChange={onDate}
        days={days}
        availability={availability}
        tenant={grid.tenant}
        onVisibleStart={onVisibleStart}
      />
      <View className="mt-4">
        <SlotGrid timezone={timezone} date={date} {...grid} />
      </View>
    </View>
  );
}
