import { Stack } from 'expo-router';
import { colors } from '@/lib/theme';

// Groups bookings/index + bookings/[id] into a single "Bookings" tab with its
// own navigation stack (without this, each file becomes a separate tab).
// Screens draw their own <ScreenHeader> with a visible back button.

// Opening /bookings/<id> directly (e.g. from the dashboard or an alert) still
// puts the list underneath, so "back" lands on it.
export const unstable_settings = { initialRouteName: 'index' };

export default function BookingsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
  );
}
