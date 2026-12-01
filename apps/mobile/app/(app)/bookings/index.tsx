import Feather from '@expo/vector-icons/Feather';
import { Link, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { PaymentPill, SkeletonRows } from '@/components/ui';
import { formatDay, formatMoney, formatTime, statusLabel } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { errorMessage, trpc } from '@/lib/trpc';

const PAGE_SIZE = 50;

type Tab = 'upcoming' | 'past' | 'due' | 'cancelled';
const TABS: { key: Tab; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
  { key: 'due', label: 'Payment due' },
  { key: 'cancelled', label: 'Cancelled' },
];

// Server filters per tab. `now` is fixed per mount/refresh so pages line up.
function filtersFor(tab: Tab, now: string) {
  switch (tab) {
    case 'upcoming':
      return {
        from: now,
        statuses: ['confirmed', 'pending_payment'] as ('confirmed' | 'pending_payment')[],
        order: 'asc' as const,
      };
    case 'past':
      return {
        to: now,
        statuses: ['confirmed', 'completed', 'no_show'] as (
          | 'confirmed'
          | 'completed'
          | 'no_show'
        )[],
        order: 'desc' as const,
      };
    case 'due':
      return {
        paymentStatuses: ['unpaid', 'failed'] as ('unpaid' | 'failed')[],
        priced: true,
        statuses: ['confirmed', 'completed', 'no_show'] as (
          | 'confirmed'
          | 'completed'
          | 'no_show'
        )[],
        order: 'asc' as const,
      };
    case 'cancelled':
      return {
        statuses: ['cancelled', 'expired'] as ('cancelled' | 'expired')[],
        order: 'desc' as const,
      };
  }
}

export default function BookingsListScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [now, setNow] = useState(() => new Date().toISOString());
  // "Load more" count, reset whenever the tab or search changes.
  const [paging, setPaging] = useState({ key: '', count: 1 });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const filterKey = `${tab}|${debounced}`;
  const pageCount = paging.key === filterKey ? paging.count : 1;

  const filters = useMemo(() => filtersFor(tab, now), [tab, now]);
  const pages = trpc.useQueries((t) =>
    Array.from({ length: pageCount }, (_, i) =>
      t.booking.list({
        ...filters,
        search: debounced || undefined,
        limit: PAGE_SIZE,
        offset: i * PAGE_SIZE,
      }),
    ),
  );

  const bookings = pages.flatMap((p) => p.data ?? []);
  const shown = bookings;
  const last = pages[pages.length - 1];
  const firstLoading = pages[0]?.isLoading ?? true;
  const loadingMore = pageCount > 1 && !!last?.isLoading;
  const hasMore = !!last?.data && last.data.length === PAGE_SIZE;
  const error = pages.find((p) => p.error)?.error;
  const refreshing = pages.some((p) => p.isRefetching);

  // Group rows under a day heading, in the booking's own timezone.
  let lastDay = '';

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-6 pt-16 pb-12"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setNow(new Date().toISOString());
            for (const p of pages) void p.refetch();
          }}
        />
      }
    >
      <ResponsiveContent>
        <View className="flex-row items-end justify-between">
          <View>
            <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono">
              Bookings
            </Text>
            <Text className="text-3xl font-semibold text-ink mt-1">
              {TABS.find((t) => t.key === tab)?.label}
            </Text>
          </View>
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Time off and holidays"
              onPress={() => {
                haptic.tap();
                router.push('/bookings/time-off');
              }}
              className="flex-row items-center gap-1.5 bg-surface border border-border rounded-md px-3 py-2 active:opacity-90"
            >
              <Feather name="moon" size={16} color="#1a1815" />
              <Text className="text-ink font-medium text-sm">Time off</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New booking"
              onPress={() => {
                haptic.tap();
                router.push('/bookings/new');
              }}
              className="flex-row items-center gap-1.5 bg-ink rounded-md px-3 py-2 active:opacity-90"
            >
              <Feather name="plus" size={16} color="#fbfaf8" />
              <Text className="text-bg font-medium text-sm">New</Text>
            </Pressable>
          </View>
        </View>

        <View className="flex-row items-center bg-surface border border-border rounded-md px-3 mt-5">
          <Feather name="search" size={16} color="#8a857a" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, phone or email"
            placeholderTextColor="#8a857a"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search bookings"
            className="flex-1 text-base text-ink py-2.5 px-2"
          />
          {search ? (
            <Pressable accessibilityLabel="Clear search" onPress={() => setSearch('')} hitSlop={8}>
              <Feather name="x" size={16} color="#8a857a" />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-6 mt-3">
          <View className="flex-row gap-2 px-6" accessibilityRole="tablist">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    haptic.tap();
                    setTab(t.key);
                  }}
                  className={`px-3.5 py-2 rounded-full border ${
                    on ? 'bg-ink border-ink' : 'bg-surface border-border'
                  }`}
                >
                  <Text className={`text-sm ${on ? 'text-bg font-medium' : 'text-ink'}`}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View className="mt-5">
          {firstLoading ? (
            <SkeletonRows count={6} />
          ) : shown.length === 0 ? (
            <View className="bg-surface border border-border rounded-xl p-6">
              <Text className="text-sm text-ink">
                {error
                  ? errorMessage(error)
                  : debounced
                    ? `No bookings match “${debounced}”.`
                    : EMPTY[tab]}
              </Text>
            </View>
          ) : (
            shown.map((b) => {
              const day = formatDay(b.slotStart, b.timezone);
              const header = day !== lastDay;
              lastDay = day;
              return (
                <View key={b.id}>
                  {header ? (
                    <Text className="text-[11px] uppercase tracking-wider text-ink-mute font-mono mt-4 mb-2">
                      {day}
                    </Text>
                  ) : null}
                  <Link href={`/bookings/${b.id}`} asChild>
                    <Pressable
                      accessibilityRole="button"
                      className="px-4 py-3 mb-2 flex-row items-center gap-3 bg-surface border border-border rounded-xl active:opacity-90"
                    >
                      <Text className="text-sm font-mono text-ink w-12">
                        {formatTime(b.slotStart, b.timezone)}
                      </Text>
                      <View className="flex-1">
                        <Text className="text-sm font-medium text-ink" numberOfLines={1}>
                          {b.customerName}
                        </Text>
                        <Text className="text-xs text-ink-mute" numberOfLines={1}>
                          {[b.serviceSnapshot?.name, statusLabel(b.status)]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      {b.amountCents ? (
                        <PaymentPill
                          status={b.paymentStatus}
                          amount={formatMoney(b.amountCents, b.currency)}
                        />
                      ) : null}
                    </Pressable>
                  </Link>
                </View>
              );
            })
          )}
        </View>

        {error && shown.length > 0 ? (
          <Text className="text-sm text-danger mt-3">{errorMessage(error)}</Text>
        ) : null}

        {hasMore || loadingMore ? (
          <Pressable
            onPress={() => setPaging({ key: filterKey, count: pageCount + 1 })}
            disabled={loadingMore}
            className="mt-4 bg-surface border border-border rounded-md py-3 active:opacity-90"
          >
            <Text className="text-ink text-center font-medium">
              {loadingMore ? 'Loading…' : 'Load more'}
            </Text>
          </Pressable>
        ) : null}
      </ResponsiveContent>
    </ScrollView>
  );
}

const EMPTY: Record<Tab, string> = {
  upcoming: 'Nothing coming up. Share your booking link from the Dashboard to fill your diary.',
  past: 'No past bookings yet.',
  due: 'Nobody owes you anything. 🎉',
  cancelled: 'No cancelled bookings.',
};
