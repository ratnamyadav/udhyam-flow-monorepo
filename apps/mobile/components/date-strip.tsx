import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { addDays, calendarDateParts, todayInTimeZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';

// Horizontal strip of days starting today (in the location's timezone).
// Shared by the slot picker and the time-off screen.
export function DateStrip({
  timezone,
  value,
  onChange,
  days = 21,
}: {
  timezone: string | undefined;
  value: string;
  onChange: (date: string) => void;
  days?: number;
}) {
  const today = todayInTimeZone(timezone);
  const dates = useMemo(
    () => Array.from({ length: days }, (_, i) => addDays(today, i)),
    [today, days],
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-6">
      <View className="flex-row gap-2 px-6">
        {dates.map((d, i) => {
          const on = d === value;
          const parts = calendarDateParts(d);
          return (
            <Pressable
              key={d}
              onPress={() => {
                haptic.tap();
                onChange(d);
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
  );
}
