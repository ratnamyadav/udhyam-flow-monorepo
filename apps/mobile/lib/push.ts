import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { trpc } from './trpc';

// Booking alerts for staff: new bookings, customer cancellations and
// reschedule requests are pushed by the server (packages/api/src/push.ts),
// with `{ bookingId, url, organizationId }` in the payload. Tapping one opens
// the booking, switching workspace first when it belongs to another one.
//
// The system permission prompt is never shown on its own: the dashboard and
// setup show a card that explains what alerts are for, and ask on tap.

// Show alerts while the app is open too (lists refresh when one arrives).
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
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return 'granted';
  // Android reports "denied" before the first ask on some versions; only a
  // refusal the system won't ask about again is a real "denied".
  if (status === 'denied') return canAskAgain ? 'undetermined' : 'denied';
  return 'undetermined';
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('bookings', {
    name: 'Bookings',
    description: 'New bookings, cancellations and reschedule requests',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

// The Expo push token, or null when alerts are off or this is a simulator /
// Expo Go without a project id. Prompts only when `ask` is set.
async function obtainToken(ask: boolean): Promise<string | null> {
  if (!Device.isDevice || Platform.OS === 'web') return null;
  await ensureChannel();
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && ask) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return null;
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
  if (!projectId) return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

function useRegisterMutation() {
  const register = trpc.notifications.registerPushToken.useMutation();
  return (token: string) =>
    register.mutateAsync({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
}

/**
 * Re-registers this device for alerts when the user already allowed them
 * (new sign-in, token rotation). Never prompts. Runs once per signed-in user.
 */
export function useRegisterForPush(userId: string | null | undefined) {
  const register = useRegisterMutation();
  const registerRef = useRef(register);
  registerRef.current = register;
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || done.current === userId) return;
    done.current = userId;
    void (async () => {
      try {
        const token = await obtainToken(false);
        if (!token) return;
        currentToken = token;
        await registerRef.current(token);
      } catch (err) {
        // Alerts are a convenience; never block the app on them.
        console.warn('[udyamflow] push registration failed', err);
        done.current = null;
      }
    })();
  }, [userId]);
}

/** Asks for permission (from a tap on the alerts card or Settings) and registers. */
export function useEnablePush() {
  const register = useRegisterMutation();
  return async (): Promise<PushPermission> => {
    const token = await obtainToken(true);
    if (token) {
      currentToken = token;
      await register(token);
      return 'granted';
    }
    return pushPermission();
  };
}

/** Calls `onBooking` whenever a booking alert arrives while the app is open. */
export function usePushReceived(onBooking: () => void) {
  const latest = useRef(onBooking);
  latest.current = onBooking;
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((n) => {
      if (n.request.content.data?.bookingId) latest.current();
    });
    return () => sub.remove();
  }, []);
}

// Identifiers already acted on in this process, so a remounted layout (or the
// same "last response" read again) never opens the booking twice.
const handledResponses = new Set<string>();

/**
 * Opens the booking a tapped alert points at — also when the tap launched the
 * app. If the booking belongs to another workspace, switches to it first; if
 * that fails, falls back to the bookings list with a message.
 */
export function useOpenBookingFromNotification({
  activeOrganizationId,
  switchWorkspace,
  onSwitchFailed,
}: {
  activeOrganizationId: string | undefined;
  switchWorkspace: (organizationId: string) => Promise<unknown>;
  onSwitchFailed: () => void;
}) {
  const response = Notifications.useLastNotificationResponse();
  const deps = useRef({ switchWorkspace, onSwitchFailed });
  deps.current = { switchWorkspace, onSwitchFailed };
  useEffect(() => {
    if (!response || !activeOrganizationId) return;
    const id = response.notification.request.identifier;
    if (handledResponses.has(id)) return;
    handledResponses.add(id);
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // Older native module: the in-process guard above still applies.
    }
    const data = response.notification.request.content.data ?? {};
    const url =
      typeof data.url === 'string' && /^\/bookings\/[\w-]+$/.test(data.url)
        ? (data.url as `/bookings/${string}`)
        : null;
    const orgId = typeof data.organizationId === 'string' ? data.organizationId : null;
    void (async () => {
      if (orgId && orgId !== activeOrganizationId) {
        try {
          await deps.current.switchWorkspace(orgId);
        } catch {
          deps.current.onSwitchFailed();
          router.push('/bookings');
          return;
        }
      }
      router.push(url ?? '/bookings');
    })();
  }, [response, activeOrganizationId]);
}
