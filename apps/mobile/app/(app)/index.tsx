import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { PushPromptCard } from '@/components/push-prompt';
import { Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import {
  Button,
  Card,
  Chip,
  ChipGroup,
  EmptyState,
  ErrorState,
  ListRow,
  PaymentPill,
  SectionLabel,
  SkeletonRows,
} from '@/components/ui';
import { useSession } from '@/lib/auth';
import { AUTH_URL } from '@/lib/env';
import {
  bookingStatusLabel,
  calendarDateLabel,
  formatMoney,
  formatTime,
  formatTimeRange,
  zoneNote,
} from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors } from '@/lib/theme';
import { errorMessage, trpc, useRefreshOnFocus } from '@/lib/trpc';

export default function TodayScreen() {
  const router = useRouter();
  const { data: session } = useSession();
  const me = trpc.auth.me.useQuery();
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    meta: { handlesNoOrganization: true },
  });
  // { timezone, date, bookings } — the day window is computed server-side in
  // the selected location's timezone, so times render in that timezone too.
  const locations = trpc.location.list.useQuery();
  const [pickedLocationId, setPickedLocationId] = useState<string | null>(null);
  const selectedLocation =
    locations.data?.find((l) => l.id === pickedLocationId) ?? locations.data?.[0];
  const today = trpc.booking.listToday.useQuery(
    { locationId: selectedLocation?.id },
    { enabled: !locations.isLoading, placeholderData: (prev) => prev },
  );
  const resources = trpc.resource.list.useQuery();
  const [pulling, setPulling] = useState(false);

  // Re-render every minute so "Now / Next" moves along with the clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Coming back to this tab (or the app) shows fresh bookings.
  useRefreshOnFocus(() => {
    setNow(Date.now());
    return today.refetch();
  });

  // Drift probe: if useSession() shows a user but tRPC's auth.me returns
  // null, the Cookie header plumbing has regressed. Log loud so we notice.
  useEffect(() => {
    if (session?.user && me.isFetched && !me.data) {
      console.warn(
        '[udyamflow] tRPC sees no session even though useSession() does. Cookie plumbing may be broken.',
      );
    }
  }, [session?.user, me.isFetched, me.data]);

  const bookings = today.data?.bookings ?? [];
  const resourceNames = new Map((resources.data ?? []).map((r) => [r.id, r.name]));
  const tz = today.data?.timezone;
  const zone = zoneNote(tz);

  // Money for the day, in the location's currency (bookings share it).
  const currency = bookings.find((b) => b.currency)?.currency ?? selectedLocation?.currency ?? null;
  const collected = sum(
    bookings.filter((b) => b.paymentStatus === 'paid' || b.paymentStatus === 'partially_refunded'),
  );
  const due = sum(
    bookings.filter(
      (b) =>
        (b.paymentStatus === 'unpaid' || b.paymentStatus === 'failed') &&
        b.status !== 'pending_payment',
    ),
  );

  const active = bookings.filter((b) => b.status === 'confirmed');
  const current = active.find((b) => +new Date(b.slotStart) <= now && +new Date(b.slotEnd) > now);
  const next = active.find((b) => +new Date(b.slotStart) > now);
  const left = active.filter((b) => +new Date(b.slotStart) > now).length;

  const slug = membership.data?.organizationSlug;
  const bookingUrl = slug ? `${AUTH_URL}/book/${slug}` : null;
  async function shareLink() {
    if (!bookingUrl) return;
    haptic.tap();
    const name = membership.data?.organizationName || 'us';
    await Share.share({
      message: `Book an appointment with ${name}: ${bookingUrl}`,
      url: bookingUrl,
    }).catch(() => {});
  }

  async function refresh() {
    setPulling(true);
    setNow(Date.now());
    await Promise.all([today.refetch(), locations.refetch(), resources.refetch()]);
    setPulling(false);
  }

  const summary = today.data ? daySummary(bookings.length, left, collected, due, currency) : null;

  return (
    <Screen refreshing={pulling} onRefresh={() => void refresh()}>
      <ScreenHeader
        large
        subtitle={selectedLocation?.name ?? membership.data?.organizationName ?? ' '}
        title={`${greeting(now, tz)}, ${greetingName(session?.user.name)}`}
      />

      {(locations.data?.length ?? 0) > 1 ? (
        <View className="mb-5">
          <ChipGroup label="Location">
            {locations.data?.map((location) => (
              <Chip
                key={location.id}
                label={location.name}
                selected={location.id === selectedLocation?.id}
                onPress={() => {
                  haptic.tap();
                  setPickedLocationId(location.id);
                }}
              />
            ))}
          </ChipGroup>
        </View>
      ) : null}

      {/* Metrics in words: one sentence instead of a stat row. */}
      <Card>
        <Text className="text-sm text-ink-mute">
          {today.data ? calendarDateLabel(today.data.date) : 'Today'}
          {zone ? `, ${zone}` : ''}
        </Text>
        <Text
          className="text-lg font-display font-semibold text-ink mt-0.5"
          accessibilityLiveRegion="polite"
        >
          {summary ?? ' '}
        </Text>
        <View className="flex-row gap-2 mt-4">
          <View className="flex-1">
            <Button
              tone="primary"
              label="New booking"
              icon="plus"
              onPress={() => {
                haptic.tap();
                router.push({
                  pathname: '/bookings/new',
                  params: selectedLocation ? { locationId: selectedLocation.id } : {},
                });
              }}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Share link"
              icon="share"
              disabled={!bookingUrl}
              onPress={() => void shareLink()}
            />
          </View>
        </View>
      </Card>

      {resources.data && resources.data.length === 0 ? (
        <View className="mt-5">
          <EmptyState
            title="Nobody to book yet"
            body="Customers choose a person or place and a time. Add your first one — it takes a minute, and your booking page starts taking bookings right away."
            action={{
              label: 'Add who takes bookings',
              icon: 'user-plus',
              onPress: () => {
                haptic.tap();
                router.push({ pathname: '/setup/team', params: { from: 'dashboard' } });
              },
            }}
          />
        </View>
      ) : null}

      <View className="mt-5">
        <PushPromptCard />
      </View>

      {current || next ? (
        <View className="mt-5 gap-2">
          {current ? (
            <Spotlight label="Now" booking={current} tz={tz} names={resourceNames} />
          ) : null}
          {next ? <Spotlight label="Next" booking={next} tz={tz} names={resourceNames} /> : null}
        </View>
      ) : null}

      <SectionLabel>Today's bookings</SectionLabel>
      {today.isLoading || locations.isLoading ? (
        <SkeletonRows count={5} />
      ) : today.error && !today.data ? (
        <ErrorState
          message={errorMessage(today.error)}
          onRetry={() => void today.refetch()}
          retrying={today.isFetching}
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          title="No bookings today"
          body="Share your booking link on WhatsApp, Instagram or your Google profile, or add a walk-in yourself."
          action={{
            label: 'Share booking link',
            icon: 'share',
            disabled: !bookingUrl,
            onPress: () => void shareLink(),
          }}
        >
          {bookingUrl ? (
            <Text className="text-sm text-ink mt-3" selectable>
              {bookingUrl.replace(/^https?:\/\//, '')}
            </Text>
          ) : null}
        </EmptyState>
      ) : (
        <Card padded={false}>
          {bookings.map((b, i) => {
            const past = +new Date(b.slotEnd) <= now;
            const what = [b.serviceSnapshot?.name, resourceNames.get(b.resourceId)]
              .filter(Boolean)
              .join(', ');
            return (
              <ListRow
                key={b.id}
                divider={i > 0}
                dim={past && b.status === 'confirmed'}
                title={b.customerName}
                subtitle={[
                  formatTime(b.slotStart, tz),
                  b.status === 'confirmed' ? null : bookingStatusLabel(b.status),
                  b.customerConfirmedAt ? 'Confirmed on WhatsApp' : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                meta={what || null}
                right={
                  b.amountCents ? (
                    <PaymentPill
                      status={b.paymentStatus}
                      amount={formatMoney(b.amountCents, b.currency)}
                    />
                  ) : null
                }
                onPress={() => router.push(`/bookings/${b.id}`)}
              />
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

type TodayBooking = {
  id: string;
  customerName: string;
  slotStart: Date | string;
  slotEnd: Date | string;
  resourceId: string;
  serviceSnapshot: { name: string } | null;
};

function sum(rows: { amountCents: number | null }[]) {
  return rows.reduce((total, b) => total + (b.amountCents ?? 0), 0);
}

// "6 bookings, 3 still to come. ₹2,400 collected, ₹800 due."
function daySummary(
  total: number,
  left: number,
  collected: number,
  due: number,
  currency: string | null,
) {
  if (total === 0) return 'Nothing booked yet.';
  const parts = [
    `${total} booking${total === 1 ? '' : 's'}${left > 0 ? `, ${left} still to come` : ', all done'}.`,
  ];
  const money = [
    collected > 0 ? `${formatMoney(collected, currency)} collected` : null,
    due > 0 ? `${formatMoney(due, currency)} due` : null,
  ].filter(Boolean);
  if (money.length) parts.push(`${money.join(', ')}.`);
  return parts.join(' ');
}

function Spotlight({
  label,
  booking,
  tz,
  names,
}: {
  label: 'Now' | 'Next';
  booking: TodayBooking;
  tz: string | undefined;
  names: Map<string, string>;
}) {
  const router = useRouter();
  const isNow = label === 'Now';
  const when = formatTimeRange(booking.slotStart, booking.slotEnd, tz);
  const what = [booking.serviceSnapshot?.name, names.get(booking.resourceId)]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      onPress={() => router.push(`/bookings/${booking.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${booking.customerName}, ${when}${what ? `, ${what}` : ''}`}
      className={`rounded-container p-4 flex-row items-center gap-3 active:opacity-90 ${
        isNow ? 'bg-ink' : 'bg-surface border border-border'
      }`}
    >
      <View className={`rounded-control px-2 py-0.5 ${isNow ? 'bg-brand' : 'bg-surface-mute'}`}>
        <Text className={`text-xs font-semibold ${isNow ? 'text-on-brand' : 'text-ink'}`}>
          {label}
        </Text>
      </View>
      <View className="flex-1">
        <Text
          className={`text-base font-semibold ${isNow ? 'text-surface' : 'text-ink'}`}
          numberOfLines={1}
        >
          {booking.customerName}
        </Text>
        <Text className={`text-sm ${isNow ? 'text-surface' : 'text-ink-mute'}`} numberOfLines={1}>
          {[when, what].filter(Boolean).join(', ')}
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color={isNow ? colors.surface : colors.inkSoft} />
    </Pressable>
  );
}

function greeting(now: number, tz: string | undefined) {
  let hour = new Date(now).getHours();
  try {
    hour = Number(
      new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: tz }).format(
        now,
      ),
    );
  } catch {
    // device time
  }
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// "Anika Patel" → "Anika"; "Dr. Anika Patel" → "Dr. Patel".
const TITLE = /^(dr|mr|mrs|ms|miss|prof)\.?$/i;
function greetingName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'there';
  if (TITLE.test(parts[0]!) && parts.length > 1) return `${parts[0]} ${parts[parts.length - 1]}`;
  return parts[0]!;
}
