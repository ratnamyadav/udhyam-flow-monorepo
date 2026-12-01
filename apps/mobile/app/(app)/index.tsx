import Feather from '@expo/vector-icons/Feather';
import { Link, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { Button, PaymentPill, SkeletonRows } from '@/components/ui';
import { useSession } from '@/lib/auth';
import { AUTH_URL } from '@/lib/env';
import { calendarDateParts, formatMoney, formatTime, statusLabel } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { errorMessage, trpc } from '@/lib/trpc';

export default function DashboardScreen() {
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
    { enabled: !locations.isLoading },
  );
  const resources = trpc.resource.list.useQuery();

  // Re-render every minute so "Now / Next" moves along with the clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Drift probe: if useSession() shows a user but tRPC's auth.me returns
  // null, the Cookie header plumbing has regressed. Log loud so we notice.
  useEffect(() => {
    if (session?.user && me.isFetched && !me.data) {
      console.warn(
        '[udyamflow] tRPC sees no session even though useSession() does. Cookie plumbing may be broken.',
      );
    }
  }, [session?.user, me.isFetched, me.data]);

  const first = greetingName(session?.user.name);
  const bookings = today.data?.bookings ?? [];
  const resourceNames = new Map((resources.data ?? []).map((r) => [r.id, r.name]));
  const tz = today.data?.timezone;
  const day = today.data ? calendarDateParts(today.data.date) : null;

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

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-6 pt-16 pb-12"
      refreshControl={
        <RefreshControl
          refreshing={today.isRefetching}
          onRefresh={() => {
            setNow(Date.now());
            void today.refetch();
            void locations.refetch();
            void resources.refetch();
          }}
        />
      }
    >
      <ResponsiveContent>
        <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono">
          {selectedLocation?.name ?? membership.data?.organizationName ?? ' '}
        </Text>
        <Text className="text-3xl font-semibold text-ink mt-1">Good day, {first}</Text>
        {(locations.data?.length ?? 0) > 1 && (
          <View className="flex-row flex-wrap gap-2 mt-4">
            {locations.data?.map((location) => {
              const on = location.id === selectedLocation?.id;
              return (
                <Pressable
                  key={location.id}
                  onPress={() => {
                    haptic.tap();
                    setPickedLocationId(location.id);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  className={`px-3 py-2 border rounded-md ${
                    on ? 'bg-ink border-ink' : 'bg-surface border-border'
                  }`}
                >
                  <Text className={on ? 'text-bg font-medium' : 'text-ink'}>{location.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View className="flex-row gap-2 mt-7">
          <Metric label="Today" value={today.data ? String(bookings.length) : '–'} />
          <Metric label="Collected" value={today.data ? formatMoney(collected, currency) : '–'} />
          <Metric
            label="Due"
            value={today.data ? formatMoney(due, currency) : '–'}
            tone={due > 0 ? 'warn' : undefined}
          />
        </View>

        <View className="flex-row gap-2 mt-3">
          <View className="flex-1">
            <Button
              tone="primary"
              label="New booking"
              icon={<Feather name="plus" size={16} color="#fbfaf8" />}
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
              icon={<Feather name="share" size={16} color="#1a1815" />}
              disabled={!bookingUrl}
              onPress={() => void shareLink()}
            />
          </View>
        </View>

        {resources.data && resources.data.length === 0 ? (
          <View className="mt-7 bg-surface border border-border rounded-xl p-5">
            <Text className="text-base text-ink font-medium">Nobody to book yet</Text>
            <Text className="text-sm text-ink-mute mt-1 leading-relaxed">
              Customers choose a person or place and a time. Add your first one — it takes a minute,
              and your booking page starts taking bookings right away.
            </Text>
            <View className="mt-4">
              <Button
                tone="primary"
                label="Add who takes bookings"
                icon={<Feather name="user-plus" size={16} color="#fbfaf8" />}
                onPress={() => {
                  haptic.tap();
                  router.push({ pathname: '/setup/team', params: { from: 'dashboard' } });
                }}
              />
            </View>
          </View>
        ) : null}

        {current || next ? (
          <View className="mt-7 gap-2">
            {current ? (
              <Spotlight label="Now" booking={current} tz={tz} names={resourceNames} />
            ) : null}
            {next ? <Spotlight label="Next" booking={next} tz={tz} names={resourceNames} /> : null}
          </View>
        ) : null}

        <Text className="text-xs uppercase tracking-wider text-ink-mute font-mono mt-9 mb-3">
          Today's bookings
          {day ? ` · ${day.weekday} ${day.day} ${day.month}` : ''}
          {tz ? ` · ${tz}` : ''}
        </Text>
        {today.isLoading || locations.isLoading ? (
          <SkeletonRows count={5} />
        ) : today.error ? (
          <Text className="text-sm text-danger">{errorMessage(today.error)}</Text>
        ) : bookings.length === 0 ? (
          <View className="bg-surface border border-border rounded-xl p-6">
            <Text className="text-base text-ink font-medium">No bookings today</Text>
            <Text className="text-sm text-ink-mute mt-1 leading-relaxed">
              Share your booking link on WhatsApp, Instagram or your Google profile, or add a
              walk-in yourself.
            </Text>
            {bookingUrl ? (
              <Text className="text-xs font-mono text-ink mt-3" selectable>
                {bookingUrl}
              </Text>
            ) : null}
            <View className="mt-4">
              <Button
                label="Share booking link"
                icon={<Feather name="share" size={16} color="#1a1815" />}
                disabled={!bookingUrl}
                onPress={() => void shareLink()}
              />
            </View>
          </View>
        ) : (
          <View className="bg-surface border border-border rounded-xl overflow-hidden">
            {bookings.map((b, i) => {
              const past = +new Date(b.slotEnd) <= now;
              return (
                <Link key={b.id} href={`/bookings/${b.id}`} asChild>
                  <Pressable
                    accessibilityRole="button"
                    className={`px-4 py-3 flex-row items-center gap-3 active:opacity-90 ${
                      i > 0 ? 'border-t border-border' : ''
                    } ${past && b.status === 'confirmed' ? 'opacity-60' : ''}`}
                  >
                    <View className="flex-1">
                      <Text className="text-sm font-medium text-ink">{b.customerName}</Text>
                      <Text className="text-xs text-ink-mute font-mono">
                        {formatTime(b.slotStart, tz)}
                        {' · '}
                        {statusLabel(b.status)}
                        {b.customerConfirmedAt ? ' · ✓ on WhatsApp' : ''}
                      </Text>
                      {b.serviceSnapshot?.name || resourceNames.get(b.resourceId) ? (
                        <Text className="text-xs text-ink-mute mt-0.5" numberOfLines={1}>
                          {[b.serviceSnapshot?.name, resourceNames.get(b.resourceId)]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      ) : null}
                    </View>
                    {b.amountCents ? (
                      <PaymentPill
                        status={b.paymentStatus}
                        amount={formatMoney(b.amountCents, b.currency)}
                      />
                    ) : null}
                  </Pressable>
                </Link>
              );
            })}
          </View>
        )}
      </ResponsiveContent>
    </ScrollView>
  );
}

type TodayBooking = {
  id: string;
  customerName: string;
  slotStart: Date | string;
  slotEnd: Date | string;
  resourceId: string;
  serviceSnapshot: { name: string } | null;
  amountCents: number | null;
  status: string;
};

function sum(rows: { amountCents: number | null }[]) {
  return rows.reduce((total, b) => total + (b.amountCents ?? 0), 0);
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
  return (
    <Link href={`/bookings/${booking.id}`} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${booking.customerName} at ${formatTime(booking.slotStart, tz)}`}
        className={`rounded-xl p-4 flex-row items-center gap-3 active:opacity-90 ${
          label === 'Now' ? 'bg-ink' : 'bg-surface border border-border'
        }`}
      >
        <View
          className={`rounded-md px-2 py-1 ${label === 'Now' ? 'bg-accent' : 'bg-surface-mute'}`}
        >
          <Text
            className={`text-[11px] font-mono uppercase ${label === 'Now' ? 'text-bg' : 'text-ink'}`}
          >
            {label}
          </Text>
        </View>
        <View className="flex-1">
          <Text
            className={`text-base font-medium ${label === 'Now' ? 'text-bg' : 'text-ink'}`}
            numberOfLines={1}
          >
            {booking.customerName}
          </Text>
          <Text
            className={`text-xs ${label === 'Now' ? 'text-bg opacity-80' : 'text-ink-mute'}`}
            numberOfLines={1}
          >
            {[
              `${formatTime(booking.slotStart, tz)}–${formatTime(booking.slotEnd, tz)}`,
              booking.serviceSnapshot?.name,
              names.get(booking.resourceId),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Feather name="chevron-right" size={18} color={label === 'Now' ? '#fbfaf8' : '#8a857a'} />
      </Pressable>
    </Link>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'warn' }) {
  return (
    <View
      accessibilityLabel={`${label}: ${value}`}
      className="flex-1 bg-surface border border-border rounded-xl p-3.5"
    >
      <Text className="text-[11px] uppercase tracking-wider text-ink-mute font-mono">{label}</Text>
      <Text
        className={`text-lg font-semibold mt-1 font-mono ${tone === 'warn' ? 'text-danger' : 'text-ink'}`}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}

// "Anika Patel" → "Anika"; "Dr. Anika Patel" → "Dr. Patel".
const TITLE = /^(dr|mr|mrs|ms|miss|prof)\.?$/i;
function greetingName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'there';
  if (TITLE.test(parts[0]!) && parts.length > 1) return `${parts[0]} ${parts[parts.length - 1]}`;
  return parts[0]!;
}
