import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { addDays, calendarDateParts, todayInTimeZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';

export type Slot = { start: string; end: string; displayTime: string };

// Date strip + slot grid for the staff screens (new booking, reschedule).
// The caller owns the query; this only renders and reports picks.
export function SlotPicker({
  timezone,
  date,
  onDate,
  slots,
  loading,
  error,
  selected,
  onSelect,
  days = 21,
  emptyText = 'No free times on this day. Try another date or person.',
}: {
  timezone: string | undefined;
  date: string;
  onDate: (date: string) => void;
  slots: Slot[];
  loading: boolean;
  error?: string | null;
  selected: string | null;
  onSelect: (slot: Slot) => void;
  days?: number;
  emptyText?: string;
}) {
  const today = todayInTimeZone(timezone);
  const dates = useMemo(
    () => Array.from({ length: days }, (_, i) => addDays(today, i)),
    [today, days],
  );
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-6">
        <View className="flex-row gap-2 px-6">
          {dates.map((d, i) => {
            const on = d === date;
            const parts = calendarDateParts(d);
            return (
              <Pressable
                key={d}
                onPress={() => {
                  haptic.tap();
                  onDate(d);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${i === 0 ? 'Today, ' : ''}${parts.weekday} ${parts.day} ${parts.month}`}
                className={`w-14 items-center py-2 rounded-md border ${
                  on ? 'bg-ink border-ink' : 'bg-surface border-border'
                }`}
              >
                <Text
                  className={`text-[11px] uppercase font-mono ${on ? 'text-bg' : 'text-ink-mute'}`}
                >
                  {i === 0 ? 'Today' : parts.weekday}
                </Text>
                <Text className={`text-lg font-semibold ${on ? 'text-bg' : 'text-ink'}`}>
                  {parts.day}
                </Text>
                <Text className={`text-[11px] ${on ? 'text-bg' : 'text-ink-mute'}`}>
                  {parts.month}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View className="mt-4">
        {loading ? (
          <View className="flex-row flex-wrap gap-2">
            {Array.from({ length: 8 }, (_, i) => (
              <View key={i} className="w-[68px] h-9 rounded-md bg-surface-mute" />
            ))}
          </View>
        ) : error ? (
          <Text className="text-sm text-danger">{error}</Text>
        ) : slots.length === 0 ? (
          <Text className="text-sm text-ink-mute">{emptyText}</Text>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {slots.map((s) => {
              const on = selected === s.start;
              return (
                <Pressable
                  key={s.start}
                  onPress={() => {
                    haptic.tap();
                    onSelect(s);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`At ${s.displayTime}`}
                  className={`px-3 py-2 rounded-md border ${
                    on ? 'bg-ink border-ink' : 'bg-surface border-border'
                  }`}
                >
                  <Text className={`text-[13px] font-mono ${on ? 'text-bg' : 'text-ink'}`}>
                    {s.displayTime}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}
