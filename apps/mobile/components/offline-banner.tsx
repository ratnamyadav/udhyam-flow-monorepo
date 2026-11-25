import { useNetworkState } from 'expo-network';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
      <Text className="text-bg text-xs text-center font-medium">
        You're offline. Showing the last data we loaded.
      </Text>
    </View>
  );
}
