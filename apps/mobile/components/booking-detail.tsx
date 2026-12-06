import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirm, useToast } from '@/components/feedback';
import { ResponsiveContent } from '@/components/responsive';
import { GUTTER, Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import {
  Button,
  Card,
  Chip,
  ChipGroup,
  DetailRow,
  ErrorState,
  type IconName,
  Notice,
  SectionLabel,
  SkeletonRows,
  StatusBadge,
} from '@/components/ui';
import {
  bookingStatusLabel,
  formatDay,
  formatMoney,
  formatTime,
  formatTimeRange,
  paymentStatusLabel,
  zoneNote,
} from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors } from '@/lib/theme';
import { errorMessage, trpc, trpcErrorCode } from '@/lib/trpc';

const PAY_METHODS = [
  ['cash', 'Cash'],
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['other', 'Other'],
] as const;
type PayMethod = (typeof PAY_METHODS)[number][0];

// One booking: who, when, payment, and the owner's actions. Full screen at
// /bookings/[id] (phones, deep links); `embedded` in the right pane of the
// tablet bookings screen, where there's no header or back button.
export function BookingDetail({
  id,
  embedded = false,
  onDismiss,
}: {
  id: string;
  embedded?: boolean;
  /** Embedded only: clears the selection when the booking can't be found. */
  onDismiss?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const utils = trpc.useUtils();
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    meta: { handlesNoOrganization: true },
  });
  const query = trpc.booking.get.useQuery({ id }, { enabled: !!id });
  const booking = query.data;
  const [method, setMethod] = useState<PayMethod | null>(null);

  const done = (message: string, undo?: () => void) => () => {
    haptic.success();
    void utils.booking.invalidate();
    toast.success(message, undo ? { label: 'Undo', onPress: undo } : undefined);
  };
  const reopen = trpc.booking.reopen.useMutation({
    onSuccess: done('Marked as confirmed again'),
  });
  const undoReopen = () => booking && reopen.mutate({ id: booking.id });
  const cancel = trpc.booking.cancel.useMutation({ onSuccess: done('Booking cancelled') });
  const noShow = trpc.booking.markNoShow.useMutation({
    onSuccess: done('Marked as a no-show', undoReopen),
  });
  const complete = trpc.booking.markComplete.useMutation({
    onSuccess: done('Marked complete', undoReopen),
  });
  const undoPaid = trpc.booking.undoMarkPaid.useMutation({
    onSuccess: done('Payment removed'),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const markPaid = trpc.booking.markPaid.useMutation({
    onSuccess: () => {
      setMethod(null);
      done('Marked as paid', () => booking && undoPaid.mutate({ id: booking.id }))();
    },
  });
  const busy =
    cancel.isPending ||
    noShow.isPending ||
    complete.isPending ||
    markPaid.isPending ||
    reopen.isPending;
  const mutationError =
    cancel.error ?? noShow.error ?? complete.error ?? markPaid.error ?? reopen.error;

  const header = (
    <ScreenHeader back backHref="/bookings" backLabel="Back to bookings" title="Booking" />
  );

  if (query.isLoading) {
    return (
      <DetailFrame embedded={embedded} header={header}>
        <SkeletonRows count={4} />
      </DetailFrame>
    );
  }
  if (!booking) {
    const notHere = trpcErrorCode(query.error) === 'NOT_FOUND';
    return (
      <DetailFrame embedded={embedded} header={header}>
        <ErrorState
          title={notHere ? 'Booking not found' : "Couldn't load this booking"}
          message={
            notHere
              ? `It isn't in ${membership.data?.organizationName ?? 'this business'}. If it belongs to another business, switch to it in Settings.`
              : errorMessage(query.error)
          }
          onRetry={notHere ? undefined : () => void query.refetch()}
          retrying={query.isFetching}
          action={
            embedded
              ? notHere && onDismiss
                ? { label: 'Close', onPress: onDismiss }
                : undefined
              : {
                  label: notHere ? 'Go to bookings' : 'Back',
                  onPress: () => (notHere ? router.replace('/bookings') : router.back()),
                }
          }
        />
      </DetailFrame>
    );
  }

  const tz = booking.timezone;
  const zone = zoneNote(tz);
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

  async function confirmCancel() {
    if (!booking) return;
    haptic.warning();
    const ok = await confirm({
      title: 'Cancel this booking?',
      message: `${booking.customerName} will be told it's cancelled.${
        booking.paymentStatus === 'paid' ? ' Refunds are issued from the web dashboard.' : ''
      }`,
      confirmLabel: 'Cancel booking',
      cancelLabel: 'Keep booking',
      destructive: true,
    });
    if (!ok) return;
    resetErrors();
    cancel.mutate({ id: booking.id });
  }

  async function confirmPaid(m: PayMethod) {
    if (!booking) return;
    const label = PAY_METHODS.find(([k]) => k === m)?.[1] ?? 'Other';
    const ok = await confirm({
      title: `Mark ${amount} as paid?`,
      message: `${booking.customerName} paid by ${label.toLowerCase()} at the desk. You can undo it for 15 minutes.`,
      confirmLabel: 'Mark as paid',
      cancelLabel: 'Not yet',
    });
    if (!ok) return;
    resetErrors();
    markPaid.mutate({ id: booking.id, method: m });
  }

  const paymentLine =
    booking.paymentStatus === 'paid' && booking.paymentProvider
      ? `Paid ${PROVIDER_LABEL[booking.paymentProvider] ?? 'at the desk'}`
      : booking.amountCents && booking.paymentStatus === 'unpaid'
        ? 'Due'
        : paymentStatusLabel(booking.paymentStatus);

  return (
    <DetailFrame embedded={embedded} header={header}>
      <View className="flex-row items-center gap-2">
        <StatusBadge status={booking.status} />
        {booking.source === 'staff' ? (
          <Text className="text-sm text-ink-mute">Added by your team</Text>
        ) : null}
      </View>
      <Text
        accessibilityRole="header"
        className="text-2xl font-display font-semibold text-ink mt-2"
      >
        {booking.customerName}
      </Text>
      <Text className="text-base text-ink-mute mt-0.5" selectable>
        {[booking.customerPhone, booking.customerEmail].filter(Boolean).join(', ') ||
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

      <View className="mt-5">
        <Card>
          <DetailRow label="Date" value={formatDay(booking.slotStart, tz)} />
          <DetailRow
            label="Time"
            value={`${formatTimeRange(booking.slotStart, booking.slotEnd, tz)}${zone ? ` (${zone})` : ''}`}
          />
          <DetailRow label="With" value={booking.resourceName} />
          {booking.serviceName ? <DetailRow label="Service" value={booking.serviceName} /> : null}
          <DetailRow label="Location" value={booking.locationName} />
          <DetailRow label="Status" value={bookingStatusLabel(booking.status)} />
          {booking.customerConfirmedAt ? (
            <DetailRow label="Customer" value="Confirmed on WhatsApp" />
          ) : null}
          <DetailRow label="Payment" value={paymentLine} />
          {booking.amountCents ? <DetailRow label="Amount" value={amount} /> : null}
          {booking.refundedCents > 0 ? (
            <DetailRow
              label="Refunded"
              value={formatMoney(booking.refundedCents, booking.currency)}
            />
          ) : null}
          {booking.status === 'pending_payment' && booking.holdExpiresAt ? (
            <DetailRow label="Held until" value={formatTime(booking.holdExpiresAt, tz)} />
          ) : null}
          {booking.cancelReason ? <DetailRow label="Reason" value={booking.cancelReason} /> : null}
          <DetailRow label="Reference" value={booking.id.slice(-6).toUpperCase()} />
        </Card>
      </View>

      {booking.meetingUrl ? (
        <View className="mt-3">
          <Button
            label="Open video room"
            icon="video"
            onPress={() => void WebBrowser.openBrowserAsync(booking.meetingUrl!)}
          />
        </View>
      ) : null}

      {mutationError ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(mutationError)}</Notice>
        </View>
      ) : null}

      {owes ? (
        <>
          <SectionLabel>{`${amount} due`}</SectionLabel>
          <Card>
            <Text className="text-sm text-ink mb-3">How did the customer pay?</Text>
            <ChipGroup label="Payment method">
              {PAY_METHODS.map(([m, label]) => (
                <Chip
                  key={m}
                  label={label}
                  selected={method === m}
                  disabled={busy}
                  onPress={() => {
                    haptic.tap();
                    setMethod(m);
                  }}
                />
              ))}
            </ChipGroup>
            <View className="mt-4">
              <Button
                tone="primary"
                icon="check-circle"
                label={method ? `Mark ${amount} as paid` : 'Choose how they paid'}
                busy={markPaid.isPending}
                busyLabel="Saving…"
                disabled={!method || busy}
                onPress={() => method && void confirmPaid(method)}
              />
            </View>
          </Card>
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
                  icon="calendar"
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
              onPress={() => void confirmCancel()}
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
    </DetailFrame>
  );
}

const PROVIDER_LABEL: Record<string, string> = {
  stripe: 'online by card',
  cashfree: 'online (UPI or card)',
  cash: 'in cash',
  upi: 'by UPI at the desk',
  card: 'by card at the desk',
  other: 'at the desk',
};

function ContactButton({ icon, label, url }: { icon: IconName; label: string; url: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptic.tap();
        void Linking.openURL(url).catch(() =>
          Alert.alert(`Can't open ${label}`, 'No app on this phone can open it.'),
        );
      }}
      className="flex-1 min-h-14 items-center justify-center gap-1 py-2.5 bg-surface border border-border-strong rounded-control active:opacity-80"
    >
      <Feather name={icon} size={20} color={colors.ink} />
      <Text className="text-sm text-ink font-medium">{label}</Text>
    </Pressable>
  );
}

function DetailFrame({
  embedded,
  header,
  children,
}: {
  embedded: boolean;
  header: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  if (!embedded) return <Screen header={header}>{children}</Screen>;
  // The pane sits inside the list screen's <Screen>, which already handles the
  // top and side insets and keyboard avoidance.
  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{
        paddingHorizontal: GUTTER,
        paddingTop: 12,
        paddingBottom: insets.bottom + 32,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <ResponsiveContent>{children}</ResponsiveContent>
    </ScrollView>
  );
}
