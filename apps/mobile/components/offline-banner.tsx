import { useNetworkState } from 'expo-network';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/text';

// Thin strip at the top while the device is offline, so a stale list or a
// failed tap isn't mistaken for "no bookings".
export function OfflineBanner() {
  const network = useNetworkState();
  const insets = useSafeAreaInsets();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  if (!offline) return null;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="bg-ink px-4 pb-2"
      style={{ paddingTop: insets.top + 6 }}
    >
      <Text className="text-surface text-sm text-center font-medium">
        You're offline. Showing what was last loaded.
      </Text>
    </View>
  );
}
