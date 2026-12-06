import Feather from '@expo/vector-icons/Feather';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { getQueryKey } from '@trpc/react-query';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  SectionList,
  useWindowDimensions,
  View,
} from 'react-native';
import { BookingDetail } from '@/components/booking-detail';
import { ResponsiveContent } from '@/components/responsive';
import { Screen, ScreenHeader, useListPadding } from '@/components/screen';
import { Text, TextInput } from '@/components/text';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  ListRow,
  Notice,
  PaymentPill,
  SkeletonRows,
} from '@/components/ui';
import { bookingStatusLabel, formatDay, formatMoney, formatTime } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors } from '@/lib/theme';
import { errorMessage, trpc, useRefreshOnFocus } from '@/lib/trpc';

const PAGE_SIZE = 50;

// From this window width the screen is master-detail: the list on the left,
// the picked booking on the right. Narrower windows (phones, narrow iPad split
// view) keep the single list that pushes /bookings/[id].
const TWO_PANE_MIN_WIDTH = 768;
const listPaneWidth = (windowWidth: number) =>
  Math.round(Math.min(440, Math.max(340, windowWidth * 0.4)));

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
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [now, setNow] = useState(() => new Date().toISOString());
  const [pulling, setPulling] = useState(false);
  const padding = useListPadding(false);
  const { width } = useWindowDimensions();
  const twoPane = width >= TWO_PANE_MIN_WIDTH;
  // Two-pane selection lives in `?selected=` so it survives rotation and
  // resizing (it's ignored, not lost, while the window is narrow) and other
  // screens can link to /bookings?selected=<id>.
  const params = useLocalSearchParams<{ selected?: string }>();
  const selected = typeof params.selected === 'string' && params.selected ? params.selected : null;
  // This screen's own navigation, not router.setParams (which targets whatever
  // route is focused, e.g. a pushed booking or "New booking" on top).
  const navigation = useNavigation<{ setParams: (p: { selected?: string }) => void }>();
  const select = (id: string | null) => navigation.setParams({ selected: id ?? undefined });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const input = useMemo(
    () => ({ ...filtersFor(tab, now), search: debounced || undefined, limit: PAGE_SIZE }),
    [tab, now, debounced],
  );
  // booking.list pages by offset, so this is a plain infinite query under the
  // tRPC key — `utils.booking.invalidate()` (mutations, push alerts) still
  // refreshes it. Previous results stay on screen while a new tab, search or
  // refresh loads, instead of flashing back to a skeleton.
  const list = useInfiniteQuery({
    queryKey: getQueryKey(trpc.booking.list, input, 'infinite'),
    queryFn: ({ pageParam }) => utils.client.booking.list.query({ ...input, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    placeholderData: keepPreviousData,
  });

  useRefreshOnFocus(() => list.refetch());

  const rows = useMemo(() => list.data?.pages.flat() ?? [], [list.data]);
  // Two panes with nothing picked: show the first booking rather than an
  // empty half-screen. Once something is picked it stays, even if a change
  // (cancel, mark paid) moves it out of the current tab.
  const firstId = rows[0]?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `select` is a new closure every render; it only wraps router.setParams.
  useEffect(() => {
    if (twoPane && !selected && firstId) select(firstId);
  }, [twoPane, selected, firstId]);
  // Day sections, in each booking's own timezone.
  const sections = useMemo(() => {
    const out: { title: string; data: typeof rows }[] = [];
    for (const b of rows) {
      const day = formatDay(b.slotStart, b.timezone);
      const last = out[out.length - 1];
      if (last && last.title === day) last.data.push(b);
      else out.push({ title: day, data: [b] });
    }
    return out;
  }, [rows]);

  async function refresh() {
    setPulling(true);
    // A new "now" moves the Upcoming / Past boundary to the present.
    setNow(new Date().toISOString());
    await list.refetch();
    setPulling(false);
  }

  const switching = list.isPlaceholderData && list.isFetching;

  const header = (
    <ResponsiveContent>
      <ScreenHeader
        large
        title="Bookings"
        actions={
          <>
            <IconButton
              icon="moon"
              label="Time off and holidays"
              onPress={() => {
                haptic.tap();
                router.push('/bookings/time-off');
              }}
            />
            <Button
              tone="primary"
              size="sm"
              icon="plus"
              label="New"
              accessibilityLabel="New booking"
              onPress={() => {
                haptic.tap();
                router.push('/bookings/new');
              }}
            />
          </>
        }
      />
      <View className="flex-row items-center min-h-12 bg-surface border border-border-strong rounded-control pl-3">
        <Feather name="search" size={18} color={colors.inkMute} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, phone or email"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search bookings"
          className="flex-1 text-base text-ink py-2.5 px-2"
        />
        {switching ? <ActivityIndicator size="small" color={colors.inkMute} /> : null}
        {search ? <IconButton icon="x" label="Clear search" onPress={() => setSearch('')} /> : null}
      </View>
      <View accessibilityRole="tablist" className="flex-row flex-wrap gap-2 mt-3 mb-2">
        {TABS.map((t) => (
          <Chip
            key={t.key}
            role="tab"
            label={t.label}
            selected={t.key === tab}
            onPress={() => {
              haptic.tap();
              setTab(t.key);
            }}
          />
        ))}
      </View>
      {list.error && rows.length > 0 ? (
        <View className="mb-2">
          <Notice tone="danger">{errorMessage(list.error)}</Notice>
        </View>
      ) : null}
    </ResponsiveContent>
  );

  const listPane = (
    <SectionList
      sections={sections}
      extraData={twoPane ? selected : null}
      keyExtractor={(b) => b.id}
      contentContainerStyle={padding}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={() => void refresh()}
          tintColor={colors.ink}
          colors={[colors.ink]}
        />
      }
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (list.hasNextPage && !list.isFetchingNextPage && !list.error) {
          void list.fetchNextPage();
        }
      }}
      renderSectionHeader={({ section }) => (
        <ResponsiveContent>
          <Text
            accessibilityRole="header"
            className="text-sm font-semibold text-ink-mute mt-4 mb-2"
          >
            {section.title}
          </Text>
        </ResponsiveContent>
      )}
      renderItem={({ item: b }) => (
        <ResponsiveContent>
          <View className="mb-2">
            <Card padded={false} selected={twoPane && b.id === selected}>
              <ListRow
                left={
                  <Text className="text-base font-display font-semibold text-ink w-20">
                    {formatTime(b.slotStart, b.timezone)}
                  </Text>
                }
                title={b.customerName}
                subtitle={
                  [
                    b.serviceSnapshot?.name,
                    b.status === 'confirmed' ? null : bookingStatusLabel(b.status),
                  ]
                    .filter(Boolean)
                    .join(', ') || null
                }
                right={
                  b.amountCents ? (
                    <PaymentPill
                      status={b.paymentStatus}
                      amount={formatMoney(b.amountCents, b.currency)}
                    />
                  ) : null
                }
                accessibilityLabel={[
                  formatTime(b.slotStart, b.timezone),
                  b.customerName,
                  b.serviceSnapshot?.name,
                  bookingStatusLabel(b.status),
                ]
                  .filter(Boolean)
                  .join(', ')}
                selected={twoPane ? b.id === selected : undefined}
                chevron={!twoPane}
                onPress={() => (twoPane ? select(b.id) : router.push(`/bookings/${b.id}`))}
              />
            </Card>
          </View>
        </ResponsiveContent>
      )}
      ListEmptyComponent={
        <ResponsiveContent>
          <View className="mt-3">
            {list.isLoading ? (
              <SkeletonRows count={6} />
            ) : list.error ? (
              <ErrorState
                message={errorMessage(list.error)}
                onRetry={() => void list.refetch()}
                retrying={list.isFetching}
              />
            ) : debounced ? (
              <EmptyState
                title={`No bookings match “${debounced}”`}
                body="Check the spelling, or search by phone number."
              />
            ) : (
              <EmptyState
                title={EMPTY[tab].title}
                body={EMPTY[tab].body}
                action={
                  tab === 'upcoming'
                    ? {
                        label: 'New booking',
                        icon: 'plus',
                        onPress: () => router.push('/bookings/new'),
                      }
                    : undefined
                }
              />
            )}
          </View>
        </ResponsiveContent>
      }
      ListFooterComponent={
        list.isFetchingNextPage ? (
          <View className="py-4" accessibilityLabel="Loading more bookings">
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : list.hasNextPage && list.error ? (
          <ResponsiveContent>
            <Button label="Load more" onPress={() => void list.fetchNextPage()} />
          </ResponsiveContent>
        ) : null
      }
    />
  );

  // The list keeps the same place in the tree in both layouts, so rotating or
  // resizing doesn't remount it (scroll position, search and tab survive).
  return (
    <Screen scroll={false}>
      <View className="flex-1 flex-row">
        <View style={twoPane ? { width: listPaneWidth(width) } : { flex: 1 }}>{listPane}</View>
        {twoPane ? (
          <View className="flex-1 border-l border-border">
            {selected ? (
              <BookingDetail key={selected} id={selected} embedded onDismiss={() => select(null)} />
            ) : (
              <View className="flex-1 items-center justify-center px-6">
                <Feather name="calendar" size={28} color={colors.inkSoft} />
                <Text className="text-base text-ink-mute text-center mt-3">
                  {list.isLoading || rows.length > 0
                    ? 'Pick a booking to see its details'
                    : 'No bookings to show here'}
                </Text>
              </View>
            )}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const EMPTY: Record<Tab, { title: string; body: string }> = {
  upcoming: {
    title: 'Nothing coming up',
    body: 'Share your booking link from Today to fill your diary, or add a booking yourself.',
  },
  past: { title: 'No past bookings yet', body: 'Finished appointments show up here.' },
  due: { title: 'Nobody owes you anything', body: 'Unpaid bookings with a price show up here.' },
  cancelled: {
    title: 'No cancelled bookings',
    body: 'Cancelled bookings and expired holds show up here.',
  },
};
