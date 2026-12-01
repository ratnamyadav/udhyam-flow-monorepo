import Feather from '@expo/vector-icons/Feather';
import { PROFESSIONS } from '@udyamflow/tokens';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback } from 'react';
import { BackHandler, Share, Text, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { useWindowClass } from '@/components/responsive';
import { SetupShell } from '@/components/setup-shell';
import { Button } from '@/components/ui';
import { AUTH_URL } from '@/lib/env';
import { haptic } from '@/lib/haptics';
import { useSetup } from '@/lib/setup';

export default function SetupDone() {
  const router = useRouter();
  const expanded = useWindowClass() === 'expanded';
  const { state } = useSetup();

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => sub.remove();
    }, []),
  );

  if (!state.organizationId) return <Redirect href="/(app)" />;

  const role = PROFESSIONS[state.templateId].resourceLabel.toLowerCase();
  const bookable = !!state.resourceId;
  const url = `${AUTH_URL}/book/${state.slug}`;
  const shown = url.replace(/^https?:\/\//, '');

  async function share() {
    haptic.tap();
    await Share.share({
      message: `Book with ${state.business.trim()}: ${url}`,
      url,
    }).catch(() => {});
  }

  // Leaving the setup stack unmounts its state; no reset needed.
  function finish() {
    router.replace('/(app)');
  }

  const preview = (
    <BookingPreview
      {...state}
      locationName={state.locations[0]?.name}
      resourceName={state.resourceName}
    />
  );

  return (
    <SetupShell
      step="Done"
      canGoBack={false}
      title={bookable ? 'You can take bookings now' : 'Your workspace is ready'}
      subtitle={
        bookable
          ? 'Share your booking link and new bookings will show up on your dashboard.'
          : `Add a ${role} from the dashboard so customers have someone to book.`
      }
      preview={preview}
      primary={{ label: 'Go to dashboard', onPress: finish }}
    >
      <View className="gap-6">
        {expanded ? null : preview}

        <View className="bg-surface border border-border rounded-xl p-4">
          <Text className="text-sm text-ink-mute">Your booking link</Text>
          <Text selectable className="text-base text-ink font-medium mt-1">
            {shown}
          </Text>
          <View className="flex-row gap-2 mt-4">
            <View className="flex-1">
              <Button
                label="Share link"
                icon={<Feather name="share" size={16} color="#1a1815" />}
                onPress={() => void share()}
              />
            </View>
            <View className="flex-1">
              <Button
                label="Open page"
                icon={<Feather name="external-link" size={16} color="#1a1815" />}
                onPress={() => void WebBrowser.openBrowserAsync(url)}
              />
            </View>
          </View>
        </View>

        <Text className="text-sm text-ink-mute leading-relaxed">
          Free for 6 months, no card needed. Upload a logo, set working hours and connect payments
          from the web whenever you're ready.
        </Text>
      </View>
    </SetupShell>
  );
}
