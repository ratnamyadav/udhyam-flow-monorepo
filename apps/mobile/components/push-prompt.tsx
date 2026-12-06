import { useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { useToast } from '@/components/feedback';
import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { type PushPermission, pushPermission, useEnablePush } from '@/lib/push';

const DISMISSED_KEY = 'udyamflow.push-card-dismissed';

/** Current alert permission, re-read whenever the screen regains focus. */
export function usePushPermission() {
  const [status, setStatus] = useState<PushPermission | null>(null);
  useFocusEffect(
    useCallback(() => {
      void pushPermission().then(setStatus);
    }, []),
  );
  return [status, setStatus] as const;
}

/**
 * Pre-permission card: says what alerts are for, and only then triggers the
 * system prompt. Hidden once alerts are on, on simulators, or after "Not now"
 * (Settings still offers them).
 */
export function PushPromptCard({ ignoreDismissed = false }: { ignoreDismissed?: boolean }) {
  const toast = useToast();
  const enable = useEnablePush();
  const [status, setStatus] = usePushPermission();
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (ignoreDismissed) return setDismissed(false);
      void SecureStore.getItemAsync(DISMISSED_KEY)
        .then((v) => setDismissed(v === '1'))
        .catch(() => setDismissed(false));
    }, [ignoreDismissed]),
  );

  if (!status || dismissed !== false || status === 'granted' || status === 'unavailable') {
    return null;
  }

  async function turnOn() {
    if (status === 'denied') {
      await Linking.openSettings();
      return;
    }
    setBusy(true);
    try {
      const result = await enable();
      setStatus(result);
      if (result === 'granted') {
        haptic.success();
        toast.success('Booking alerts on');
      }
    } catch {
      toast.error("Couldn't turn on alerts. Try again from Settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text className="text-base font-semibold text-ink">Get an alert when someone books</Text>
      <Text className="text-sm text-ink-mute mt-1">
        {status === 'denied'
          ? 'Notifications are off for UdyamFlow. Turn them on in your phone settings to hear about new bookings and cancellations.'
          : 'This phone will buzz for new bookings, cancellations and reschedule requests, so nothing slips past you at the desk.'}
      </Text>
      <View className="flex-row flex-wrap gap-2 mt-4">
        <Button
          tone="primary"
          size="sm"
          icon="bell"
          label={status === 'denied' ? 'Open phone settings' : 'Turn on alerts'}
          busy={busy}
          onPress={() => void turnOn()}
        />
        <Button
          tone="ghost"
          size="sm"
          label="Not now"
          onPress={() => {
            setDismissed(true);
            void SecureStore.setItemAsync(DISMISSED_KEY, '1').catch(() => {});
          }}
        />
      </View>
    </Card>
  );
}
