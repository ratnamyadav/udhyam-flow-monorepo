import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Linking, View } from 'react-native';
import { Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import { Button, Card, DetailRow, type IconName, Notice } from '@/components/ui';
import { BrandHeader, useTenantBranding } from '@/lib/branding';
import { formatDay, formatMoney, formatTime, formatTimeRange, formatZone } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors as theme } from '@/lib/theme';
import { errorMessage, trpc } from '@/lib/trpc';

// After booking. `booking` + `ref` come from the route (also when the app
// opens from the gateway's return URL
// https://udyamflow.com/book/<slug>/confirmation?booking=<id>), `pay=1` when
// the booking still needs paying. The status comes only from the server:
// "You're booked" is shown only when it says confirmed. For paid bookings we
// open checkout once, then poll until the payment webhook lands.

const POLL_MS = 3_000;
const POLL_WINDOW_MS = 2 * 60_000;

type Tone = 'ok' | 'wait' | 'bad';

export default function ConfirmationScreen() {
  const router = useRouter();
  const {
    orgSlug,
    booking: bookingId,
    ref,
    pay,
  } = useLocalSearchParams<{ orgSlug: string; booking?: string; ref?: string; pay?: string }>();
  const [pollStartedAt, setPollStartedAt] = useState(() => Date.now());
  const [pollTimedOut, setPollTimedOut] = useState(false);
  useEffect(() => {
    // Re-render when the polling window closes so the UI can say so.
    setPollTimedOut(false);
    const remaining = POLL_WINDOW_MS - (Date.now() - pollStartedAt);
    const timer = setTimeout(() => setPollTimedOut(true), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [pollStartedAt]);

  const status = trpc.booking.publicStatus.useQuery(
    { bookingId: bookingId ?? '' },
    {
      enabled: !!bookingId,
      refetchInterval: (query) => {
        const s = query.state.data?.status;
        if (s && s !== 'pending_payment') return false;
        if (query.state.data?.paymentStatus === 'failed') return false;
        return Date.now() - pollStartedAt < POLL_WINDOW_MS ? POLL_MS : false;
      },
    },
  );
  const createCheckout = trpc.payment.createCheckout.useMutation();
  const { branding, colors } = useTenantBranding(orgSlug);
  const [inBrowser, setInBrowser] = useState(false);

  const data = status.data;
  const reference = data?.referenceCode ?? ref ?? null;

  async function openCheckout() {
    if (!bookingId) return;
    try {
      const { redirectUrl } = await createCheckout.mutateAsync({ bookingId });
      setInBrowser(true);
      // Resolves when the customer closes the browser, or when the gateway's
      // return link reopens the app (the root layout dismisses the browser).
      await WebBrowser.openBrowserAsync(redirectUrl, { createTask: false });
    } catch {
      // Shown via createCheckout.error (e.g. the hold already expired).
    } finally {
      setInBrowser(false);
      setPollStartedAt(Date.now());
      void status.refetch();
    }
  }

  // Straight from "Continue to pay": open checkout once, as soon as we know
  // the booking is still waiting for payment.
  const autoOpened = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: one-shot; openCheckout reads current state
  useEffect(() => {
    if (pay !== '1' || autoOpened.current || !data) return;
    autoOpened.current = true;
    if (data.status === 'pending_payment' && data.paymentStatus !== 'failed') void openCheckout();
  }, [pay, data]);

  function checkAgain() {
    setPollStartedAt(Date.now());
    void status.refetch();
  }

  const bookAgain = () => router.replace(orgSlug ? `/book/${orgSlug}` : '/book');

  // ---------------------------------------------------------------------------
  let view: { icon: IconName | null; title: string; body: string; tone: Tone };
  let actions: ReactNode = null;

  if (!bookingId) {
    view = {
      icon: 'help-circle',
      title: "Couldn't check your booking",
      body: 'This link is missing the booking details. Check the confirmation message the business sent you.',
      tone: 'bad',
    };
  } else if (!data && status.isLoading) {
    view = { icon: null, title: 'Checking your booking…', body: '', tone: 'wait' };
  } else if (!data) {
    // M1: never claim it's booked when we couldn't confirm that.
    view = {
      icon: 'wifi-off',
      title: "Couldn't check your booking",
      body: `${errorMessage(status.error)} Your booking may still have gone through, so keep your reference handy.`,
      tone: 'bad',
    };
    actions = (
      <Button
        tone="primary"
        tenant={colors}
        icon="refresh-cw"
        label="Try again"
        busy={status.isFetching}
        busyLabel="Checking…"
        onPress={checkAgain}
      />
    );
  } else if (data.status === 'confirmed' || data.status === 'completed') {
    view = {
      icon: 'check',
      title: "You're booked",
      body:
        data.paymentStatus === 'paid'
          ? 'Payment received. A confirmation is on its way.'
          : data.amountCents
            ? `A confirmation is on its way. Pay ${formatMoney(data.amountCents, data.currency)} at your visit.`
            : 'A confirmation is on its way.',
      tone: 'ok',
    };
  } else if (data.status === 'pending_payment' && data.paymentStatus === 'failed') {
    view = {
      icon: 'alert-circle',
      title: "Payment didn't go through",
      body: data.holdExpiresAt
        ? `Your time is held until ${formatTime(data.holdExpiresAt, data.timezone)}. Try paying again.`
        : 'Try paying again.',
      tone: 'bad',
    };
    actions = (
      <Button
        tone="primary"
        tenant={colors}
        label={`Pay ${formatMoney(data.amountCents, data.currency)}`}
        onPress={() => void openCheckout()}
        busy={createCheckout.isPending}
        busyLabel="Opening payment…"
      />
    );
  } else if (data.status === 'pending_payment') {
    view = {
      icon: null,
      title: inBrowser
        ? 'Finish paying in the browser'
        : pollTimedOut
          ? 'Still waiting for payment'
          : 'Waiting for payment…',
      body: pollTimedOut
        ? "We haven't seen your payment yet. If you paid, it can take a moment. Check again, or reopen the payment page."
        : `Pay ${formatMoney(data.amountCents, data.currency)}${
            data.holdExpiresAt ? ` before ${formatTime(data.holdExpiresAt, data.timezone)}` : ''
          } to confirm your time.`,
      tone: 'wait',
    };
    actions = (
      <>
        <Button
          tone="primary"
          tenant={colors}
          label="Open payment page"
          onPress={() => void openCheckout()}
          busy={createCheckout.isPending}
          busyLabel="Opening payment…"
        />
        {pollTimedOut ? <Button label="Check again" onPress={checkAgain} /> : null}
      </>
    );
  } else if (data.status === 'expired') {
    view = {
      icon: 'clock',
      title: 'Your hold expired',
      body: "Payment wasn't completed in time, so the time was released. Pick a new time to book again.",
      tone: 'bad',
    };
    actions = <Button tone="primary" tenant={colors} label="Pick a new time" onPress={bookAgain} />;
  } else if (data.status === 'cancelled') {
    view = {
      icon: 'x',
      title: 'Booking cancelled',
      body:
        data.paymentStatus === 'refunded' || data.paymentStatus === 'partially_refunded'
          ? 'This booking was cancelled and your payment refunded.'
          : 'This booking was cancelled.',
      tone: 'bad',
    };
    actions = <Button tone="primary" tenant={colors} label="Book again" onPress={bookAgain} />;
  } else {
    view = {
      icon: 'info',
      title: 'Your booking',
      body: 'Contact the business if anything about it looks wrong.',
      tone: 'wait',
    };
  }

  const polling =
    data?.status === 'pending_payment' && !pollTimedOut && data.paymentStatus !== 'failed';

  return (
    <Screen
      width="form"
      header={
        <ScreenHeader
          back
          backHref={orgSlug ? `/book/${orgSlug}` : '/book'}
          backLabel="Back to booking page"
          onBack={bookAgain}
        />
      }
    >
      {branding ? (
        <View className="mb-8">
          <BrandHeader branding={branding} colors={colors} />
        </View>
      ) : null}

      <StatusMark
        tone={view.tone}
        icon={view.icon}
        spinning={polling || (!data && status.isLoading)}
        accent={colors.accent}
        accentFg={colors.accentFg}
        radius={colors.radius}
      />

      <Text
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        className="text-3xl font-display font-bold text-ink mt-5"
      >
        {view.title}
      </Text>
      {view.body ? <Text className="text-base text-ink-mute mt-2">{view.body}</Text> : null}

      <View className="mt-7">
        <Card>
          {reference ? (
            <>
              <Text className="text-sm text-ink-mute">Reference</Text>
              <Text
                selectable
                className="text-2xl font-display font-semibold text-ink tracking-wider"
              >
                {reference}
              </Text>
            </>
          ) : null}
          {data ? (
            <View className={reference ? 'mt-3 border-t border-border pt-1' : ''}>
              <DetailRow label="Date" value={formatDay(data.slotStart, data.timezone)} />
              <DetailRow
                label="Time"
                value={`${formatTimeRange(data.slotStart, data.slotEnd, data.timezone)}, ${formatZone(data.timezone)}`}
              />
              {data.serviceName ? <DetailRow label="For" value={data.serviceName} /> : null}
              <DetailRow label="With" value={data.resourceName} />
              <DetailRow label="At" value={data.orgName} />
              {data.amountCents ? (
                <DetailRow label="Price" value={formatMoney(data.amountCents, data.currency)} />
              ) : null}
            </View>
          ) : null}
        </Card>
      </View>

      {branding?.publicPhone || branding?.publicEmail ? (
        <View className="mt-4 gap-2">
          <Text className="text-sm text-ink-mute">Questions for {branding.name}?</Text>
          <View className="flex-row flex-wrap gap-2">
            {branding.publicPhone ? (
              <Button
                size="sm"
                icon="phone"
                label={`Call ${branding.publicPhone}`}
                onPress={() =>
                  void Linking.openURL(`tel:${branding.publicPhone!.replace(/[^\d+]/g, '')}`)
                }
              />
            ) : null}
            {branding.publicEmail ? (
              <Button
                size="sm"
                icon="mail"
                label="Email"
                accessibilityLabel={`Email ${branding.publicEmail}`}
                onPress={() => void Linking.openURL(`mailto:${branding.publicEmail}`)}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {data?.meetingUrl && (data.status === 'confirmed' || data.status === 'completed') ? (
        <View className="mt-3">
          <Button
            label="Open video room"
            icon="video"
            onPress={() => void WebBrowser.openBrowserAsync(data.meetingUrl!)}
          />
        </View>
      ) : null}

      {createCheckout.error ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(createCheckout.error)}</Notice>
        </View>
      ) : null}

      {actions ? <View className="mt-6 gap-2">{actions}</View> : null}

      {view.tone === 'ok' ? (
        <View className="mt-6">
          <Button label="Book another appointment" onPress={bookAgain} />
        </View>
      ) : null}
    </Screen>
  );
}

// The one orchestrated moment: when the booking is confirmed the mark
// settles in (scale + fade). Reduce Motion shows it in place.
function StatusMark({
  tone,
  icon,
  spinning,
  accent,
  accentFg,
  radius,
}: {
  tone: Tone;
  icon: IconName | null;
  spinning: boolean;
  accent: string;
  accentFg: string;
  radius: number;
}) {
  const settle = useRef(new Animated.Value(tone === 'ok' ? 0 : 1)).current;
  useEffect(() => {
    if (tone !== 'ok') {
      settle.setValue(1);
      return;
    }
    haptic.success();
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return settle.setValue(1);
      settle.setValue(0);
      Animated.spring(settle, {
        toValue: 1,
        friction: 6,
        tension: 80,
        useNativeDriver: true,
      }).start();
    });
  }, [tone, settle]);

  const bg =
    tone === 'ok'
      ? { backgroundColor: accent }
      : tone === 'bad'
        ? { backgroundColor: theme.dangerSoft }
        : { backgroundColor: theme.surfaceMute };
  const fg = tone === 'ok' ? accentFg : tone === 'bad' ? theme.danger : theme.ink;
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: 56,
          height: 56,
          borderRadius: Math.min(radius * 2, 28),
          alignItems: 'center',
          justifyContent: 'center',
        },
        bg,
        {
          opacity: settle,
          transform: [{ scale: settle.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
        },
      ]}
    >
      {spinning || !icon ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Feather name={icon} size={28} color={fg} />
      )}
    </Animated.View>
  );
}
