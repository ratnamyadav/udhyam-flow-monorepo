import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ComponentProps, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { Button, SectionLabel } from '@/components/ui';
import { formatDateTime, formatMoney, formatTime, statusLabel } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { errorMessage, trpc } from '@/lib/trpc';

const PAY_METHODS = [
  ['cash', 'Cash'],
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['other', 'Other'],
] as const;

export default function BookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const utils = trpc.useUtils();
  const query = trpc.booking.get.useQuery({ id }, { enabled: !!id });
  const booking = query.data;
  const [choosingMethod, setChoosingMethod] = useState(false);

  const onDone = () => {
    haptic.success();
    void utils.booking.invalidate();
  };
  const cancel = trpc.booking.cancel.useMutation({ onSuccess: onDone });
  const noShow = trpc.booking.markNoShow.useMutation({ onSuccess: onDone });
  const complete = trpc.booking.markComplete.useMutation({ onSuccess: onDone });
  const markPaid = trpc.booking.markPaid.useMutation({ onSuccess: onDone });
  // Undo for a mistaken "Mark complete" / "Mark no-show" tap.
  const reopen = trpc.booking.reopen.useMutation({ onSuccess: onDone });
  const busy =
    cancel.isPending ||
    noShow.isPending ||
    complete.isPending ||
    markPaid.isPending ||
    reopen.isPending;
  const mutationError =
    cancel.error ?? noShow.error ?? complete.error ?? markPaid.error ?? reopen.error;

  if (query.isLoading) {
    return (
      <View className="flex-1 bg-bg items-center justify-center">
        <Text className="text-sm text-ink-mute">Loading…</Text>
      </View>
    );
  }
  if (!booking) {
    return (
      <View className="flex-1 bg-bg items-center justify-center px-6">
        <Text className="text-sm text-ink-mute text-center">
          {query.error ? errorMessage(query.error) : 'Booking not found.'}
        </Text>
      </View>
    );
  }

  const tz = booking.timezone;
  const isConfirmed = booking.status === 'confirmed';
  const canCancel = isConfirmed || booking.status === 'pending_payment';
  const owes =
    !!booking.amountCents &&
    (booking.paymentStatus === 'unpaid' || booking.paymentStatus === 'failed') &&
    ['confirmed', 'completed', 'no_show'].includes(booking.status);
  const phone = booking.customerPhone?.replace(/[^\d+]/g, '') ?? '';
  const amount = formatMoney(booking.amountCents, booking.currency);

  function resetErrors() {
    cancel.reset();
    noShow.reset();
    complete.reset();
    markPaid.reset();
    reopen.reset();
  }

  function confirmCancel() {
    if (!booking) return;
    haptic.warning();
    Alert.alert(
      'Cancel booking?',
      `${booking.customerName} will be told it's cancelled.${
        booking.paymentStatus === 'paid' ? ' Refunds are issued from the web dashboard.' : ''
      }`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel booking',
          style: 'destructive',
          onPress: () => {
            resetErrors();
            cancel.mutate({ id: booking.id });
          },
        },
      ],
    );
  }

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerClassName="px-6 pt-4 pb-12">
      <ResponsiveContent>
        <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono">
          Ref · {booking.id.slice(-6).toUpperCase()}
          {booking.source === 'staff' ? ' · Added by staff' : ''}
        </Text>
        <Text className="text-3xl font-semibold text-ink mt-1">{booking.customerName}</Text>
        <Text className="text-sm text-ink-mute mt-1" selectable>
          {[booking.customerPhone, booking.customerEmail].filter(Boolean).join(' · ') ||
            'No contact details'}
        </Text>

        {phone || booking.customerEmail ? (
          <View className="flex-row gap-2 mt-4">
            {phone ? <ContactButton icon="phone" label="Call" url={`tel:${phone}`} /> : null}
            {phone ? (
              <ContactButton
                icon="message-circle"
                label="WhatsApp"
                url={`https://wa.me/${phone.replace(/^\+/, '')}`}
              />
            ) : null}
            {booking.customerEmail ? (
              <ContactButton icon="mail" label="Email" url={`mailto:${booking.customerEmail}`} />
            ) : null}
          </View>
        ) : null}

        <View className="bg-surface border border-border rounded-xl p-4 mt-6">
          <Row
            label="When"
            value={`${formatDateTime(booking.slotStart, tz)}–${formatTime(booking.slotEnd, tz)}`}
          />
          <Row label="Timezone" value={tz} />
          <Row label="With" value={booking.resourceName} />
          {booking.serviceName ? <Row label="Service" value={booking.serviceName} /> : null}
          <Row label="Location" value={booking.locationName} />
          <Row label="Status" value={statusLabel(booking.status)} />
          {booking.customerConfirmedAt ? (
            <Row label="Customer" value="Confirmed on WhatsApp" />
          ) : null}
          <Row
            label="Payment"
            value={
              booking.paymentStatus === 'paid' && booking.paymentProvider
                ? `Paid · ${PROVIDER_LABEL[booking.paymentProvider] ?? booking.paymentProvider}`
                : booking.amountCents && booking.paymentStatus === 'unpaid'
                  ? 'Due'
                  : statusLabel(booking.paymentStatus)
            }
          />
          {booking.amountCents ? <Row label="Amount" value={amount} /> : null}
          {booking.refundedCents > 0 ? (
            <Row label="Refunded" value={formatMoney(booking.refundedCents, booking.currency)} />
          ) : null}
          {booking.status === 'pending_payment' && booking.holdExpiresAt ? (
            <Row label="Hold until" value={formatTime(booking.holdExpiresAt, tz)} />
          ) : null}
          {booking.cancelReason ? <Row label="Reason" value={booking.cancelReason} /> : null}
        </View>

        {booking.meetingUrl ? (
          <View className="mt-3">
            <Button
              label="Open video room"
              icon={<Feather name="video" size={16} color="#1a1815" />}
              onPress={() => void WebBrowser.openBrowserAsync(booking.meetingUrl!)}
            />
          </View>
        ) : null}

        {mutationError ? (
          <Text className="text-sm text-danger mt-4">{errorMessage(mutationError)}</Text>
        ) : null}

        {owes ? (
          <>
            <SectionLabel>{`Payment · ${amount} due`}</SectionLabel>
            {choosingMethod ? (
              <View className="bg-surface border border-border rounded-xl p-4">
                <Text className="text-sm text-ink mb-3">How did the customer pay?</Text>
                <View className="flex-row flex-wrap gap-2">
                  {PAY_METHODS.map(([method, label]) => (
                    <Pressable
                      key={method}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => {
                        resetErrors();
                        markPaid.mutate(
                          { id: booking.id, method },
                          { onSettled: () => setChoosingMethod(false) },
                        );
                      }}
                      className="px-4 py-2.5 rounded-md bg-ink active:opacity-90"
                    >
                      <Text className="text-bg font-medium">{label}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setChoosingMethod(false)}
                    className="px-4 py-2.5 rounded-md border border-border"
                  >
                    <Text className="text-ink">Not yet</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Button
                tone="primary"
                label="Mark as paid"
                icon={<Feather name="check-circle" size={16} color="#fbfaf8" />}
                busy={markPaid.isPending}
                disabled={busy}
                onPress={() => {
                  haptic.tap();
                  setChoosingMethod(true);
                }}
              />
            )}
          </>
        ) : null}

        {canCancel ? (
          <>
            <SectionLabel>Actions</SectionLabel>
            <View className="gap-2">
              {isConfirmed ? (
                <>
                  <Button
                    tone={owes ? 'secondary' : 'primary'}
                    label="Mark complete"
                    busy={complete.isPending}
                    disabled={busy}
                    onPress={() => {
                      resetErrors();
                      complete.mutate({ id: booking.id });
                    }}
                  />
                  <Button
                    label="Reschedule"
                    disabled={busy}
                    onPress={() =>
                      router.push({ pathname: '/bookings/reschedule', params: { id: booking.id } })
                    }
                  />
                  <Button
                    label="Mark no-show"
                    busy={noShow.isPending}
                    disabled={busy}
                    onPress={() => {
                      resetErrors();
                      noShow.mutate({ id: booking.id });
                    }}
                  />
                </>
              ) : null}
              <Button
                tone="danger"
                label="Cancel booking"
                busy={cancel.isPending}
                disabled={busy}
                onPress={confirmCancel}
              />
            </View>
          </>
        ) : null}

        {booking.status === 'completed' || booking.status === 'no_show' ? (
          <>
            <SectionLabel>Actions</SectionLabel>
            <Text className="text-sm text-ink-mute mb-3">
              Marked {booking.status === 'completed' ? 'complete' : 'as a no-show'} by mistake?
            </Text>
            <Button
              label="Mark as confirmed again"
              busy={reopen.isPending}
              disabled={busy}
              onPress={() => {
                resetErrors();
                reopen.mutate({ id: booking.id });
              }}
            />
          </>
        ) : null}
      </ResponsiveContent>
    </ScrollView>
  );
}

const PROVIDER_LABEL: Record<string, string> = {
  stripe: 'online (card)',
  cashfree: 'online (UPI / card)',
  cash: 'cash',
  upi: 'UPI at desk',
  card: 'card at desk',
  other: 'at desk',
};

function ContactButton({
  icon,
  label,
  url,
}: {
  icon: ComponentProps<typeof Feather>['name'];
  label: string;
  url: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptic.tap();
        void Linking.openURL(url).catch(() =>
          Alert.alert(`Can't open ${label}`, 'No app on this device can handle it.'),
        );
      }}
      className="flex-1 items-center gap-1 py-3 bg-surface border border-border rounded-md active:opacity-90"
    >
      <Feather name={icon} size={18} color="#1a1815" />
      <Text className="text-xs text-ink">{label}</Text>
    </Pressable>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4 py-1.5">
      <Text className="text-xs uppercase tracking-wider text-ink-mute font-mono">{label}</Text>
      <Text className="text-sm text-ink flex-shrink text-right" selectable>
        {value}
      </Text>
    </View>
  );
}
