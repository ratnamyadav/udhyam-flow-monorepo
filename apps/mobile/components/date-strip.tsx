import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  View,
} from 'react-native';
import { GUTTER } from '@/components/screen';
import { Text } from '@/components/text';
import { Chip } from '@/components/ui';
import type { BrandColors } from '@/lib/branding';
import { addDays, calendarDateLabel, calendarDateParts, todayInTimeZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';

// Horizontal, virtualised strip of days from today (in the location's
// timezone) out to the booking horizon, with month shortcuts so day 60 is one
// tap away. Used by the public booking flow, staff booking, reschedule and
// time off. `availability` (free-slot count per date) greys out full days.

const ITEM_WIDTH = 60;
const ITEM_GAP = 8;
const ITEM = ITEM_WIDTH + ITEM_GAP;

export function DateStrip({
  timezone,
  value,
  onChange,
  days = 91,
  availability,
  tenant,
  onVisibleStart,
}: {
  timezone: string | undefined;
  value: string;
  onChange: (date: string) => void;
  /** How many days from today (today included). */
  days?: number;
  availability?: Map<string, number>;
  tenant?: BrandColors;
  /** First date scrolled into view, for loading availability around it. */
  onVisibleStart?: (date: string) => void;
}) {
  const today = todayInTimeZone(timezone);
  const dates = useMemo(
    () => Array.from({ length: days }, (_, i) => addDays(today, i)),
    [today, days],
  );
  const listRef = useRef<FlatList<string>>(null);
  const index = Math.max(0, dates.indexOf(value));

  // Keep the selected day in view when it changes from outside (month jump).
  useEffect(() => {
    if (index < 0) return;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
  }, [index]);

  const months = useMemo(() => {
    const seen = new Map<string, string>();
    for (const d of dates) {
      const key = d.slice(0, 7);
      if (!seen.has(key)) seen.set(key, d);
    }
    return [...seen.entries()];
  }, [dates]);

  const onScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const first = Math.max(0, Math.floor((e.nativeEvent.contentOffset.x - GUTTER) / ITEM));
      const d = dates[Math.min(first, dates.length - 1)];
      if (d) onVisibleStart?.(d);
    },
    [dates, onVisibleStart],
  );

  return (
    <View>
      {months.length > 1 ? (
        <View
          accessibilityRole="tablist"
          accessibilityLabel="Jump to month"
          className="flex-row flex-wrap gap-2 mb-3"
        >
          {months.map(([key, first]) => {
            const on = value.slice(0, 7) === key;
            const label = calendarDateParts(first).month;
            return (
              <Chip
                key={key}
                role="tab"
                label={label}
                accessibilityLabel={calendarDateParts(first).monthYear}
                selected={on}
                tenant={tenant}
                onPress={() => {
                  haptic.tap();
                  // First day of the month with free times, if we know.
                  const inMonth = dates.filter((d) => d.startsWith(key));
                  const open = availability
                    ? inMonth.find((d) => (availability.get(d) ?? 1) > 0)
                    : undefined;
                  onChange(open ?? first);
                  onVisibleStart?.(first);
                }}
              />
            );
          })}
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        horizontal
        data={dates}
        keyExtractor={(d) => d}
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -GUTTER }}
        contentContainerStyle={{ paddingHorizontal: GUTTER }}
        getItemLayout={(_, i) => ({ length: ITEM, offset: GUTTER + ITEM * i, index: i })}
        initialScrollIndex={Math.max(0, index - 1)}
        initialNumToRender={10}
        windowSize={5}
        onMomentumScrollEnd={onScrollEnd}
        onScrollToIndexFailed={() => {}}
        accessibilityRole="radiogroup"
        accessibilityLabel="Date"
        renderItem={({ item: d, index: i }) => {
          const on = d === value;
          const parts = calendarDateParts(d);
          const count = availability?.get(d);
          const full = count === 0;
          return (
            <Pressable
              onPress={() => {
                haptic.tap();
                onChange(d);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${i === 0 ? 'Today, ' : i === 1 ? 'Tomorrow, ' : ''}${calendarDateLabel(d)}${
                full ? ', no free times' : ''
              }`}
              style={[
                { width: ITEM_WIDTH, marginRight: ITEM_GAP },
                tenant ? { borderRadius: tenant.radius } : null,
                on && tenant
                  ? { backgroundColor: tenant.accent, borderColor: tenant.accent }
                  : null,
              ]}
              className={`items-center py-2 min-h-16 rounded-control border ${
                on
                  ? tenant
                    ? ''
                    : 'bg-ink border-ink'
                  : full
                    ? 'bg-bg border-border'
                    : 'bg-surface border-border-strong'
              }`}
            >
              <Text
                className={`text-xs ${on ? (tenant ? '' : 'text-surface') : 'text-ink-mute'}`}
                style={on && tenant ? { color: tenant.accentFg } : undefined}
              >
                {i === 0 ? 'Today' : parts.weekday}
              </Text>
              <Text
                className={`text-xl font-display font-semibold ${
                  on
                    ? tenant
                      ? ''
                      : 'text-surface'
                    : full
                      ? 'text-ink-soft line-through'
                      : 'text-ink'
                }`}
                style={on && tenant ? { color: tenant.accentFg } : undefined}
              >
                {parts.day}
              </Text>
              <Text
                className={`text-xs ${on ? (tenant ? '' : 'text-surface') : 'text-ink-mute'}`}
                style={on && tenant ? { color: tenant.accentFg } : undefined}
              >
                {parts.month}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
