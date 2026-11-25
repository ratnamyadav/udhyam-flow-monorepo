import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { trpc } from './trpc';

// Booking alerts for staff: new bookings, customer cancellations and
// reschedule requests are pushed by the server (packages/api/src/push.ts).
// Tapping one opens the booking.

// Show alerts while the app is open too; the dashboard refreshes anyway.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let currentToken: string | null = null;

/** The Expo push token registered for this device in this session, if any. */
export function registeredPushToken(): string | null {
  return currentToken;
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export async function pushPermission(): Promise<PushPermission> {
  if (!Device.isDevice || Platform.OS === 'web') return 'unavailable';
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

// Asks for permission (only prompts once; later calls just read the answer)
// and returns the Expo push token, or null when alerts are off or this is a
// simulator / Expo Go without a project id.
async function obtainToken(): Promise<string | null> {
  if (!Device.isDevice || Platform.OS === 'web') return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('bookings', {
      name: 'Bookings',
      description: 'New bookings, cancellations and reschedule requests',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status === 'undetermined') {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return null;
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
  if (!projectId) return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

/**
 * Registers this device for booking alerts once the user is signed in to a
 * workspace. Safe to call on every render; it runs once per signed-in user.
 */
export function useRegisterForPush(userId: string | null | undefined) {
  const register = trpc.notifications.registerPushToken.useMutation();
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || done.current === userId) return;
    done.current = userId;
    void (async () => {
      try {
        const token = await obtainToken();
        if (!token) return;
        currentToken = token;
        await register.mutateAsync({
          token,
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
        });
      } catch (err) {
        // Alerts are a convenience; never block the app on them.
        console.warn('[udyamflow] push registration failed', err);
        done.current = null;
      }
    })();
  }, [userId, register]);
}

/** Re-prompt path for Settings → "Turn on booking alerts". */
export async function enablePushFromSettings(
  register: (token: string) => Promise<unknown>,
): Promise<PushPermission> {
  const token = await obtainToken();
  if (token) {
    currentToken = token;
    await register(token);
    return 'granted';
  }
  return pushPermission();
}

// Opens the booking a tapped alert points at — also when the tap launched
// the app from scratch.
export function useOpenBookingFromNotification() {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!response) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const url = response.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/bookings/')) {
      router.push(url as `/bookings/${string}`);
    }
  }, [response]);
}
