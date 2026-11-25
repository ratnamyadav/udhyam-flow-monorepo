import type { QueryClient } from '@tanstack/react-query';
import { signOut } from './auth';
import { registeredPushToken } from './push';

/**
 * Signs out everywhere the app keeps state: stops booking alerts for this
 * account on this device, ends the session, and drops cached tenant data.
 */
export async function signOutAndReset(
  queryClient: QueryClient,
  unregisterPush: (token: string) => Promise<unknown>,
) {
  const token = registeredPushToken();
  if (token) await unregisterPush(token).catch(() => {});
  await signOut().catch(() => {});
  queryClient.clear();
}
