import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { expoAuthClient, signOut, useSession } from '@/lib/auth';
import { LEGAL_URLS, SUPPORT_URL } from '@/lib/env';
import { enablePushFromSettings, type PushPermission, pushPermission } from '@/lib/push';
import { signOutAndReset } from '@/lib/session';
import { errorMessage, trpc } from '../../lib/trpc';

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

export default function SettingsScreen() {
  const { data: session, refetch: refetchSession } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();

  // The organization tenant calls currently resolve to (server-side fallback
  // to the first membership included) + the caller's role in it.
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    meta: { handlesNoOrganization: true },
  });

  const organizations = useQuery({
    queryKey: ['auth', 'organizations'],
    queryFn: async () => {
      const res = await expoAuthClient.organization.list();
      if (res.error) throw new Error(res.error.message ?? 'Could not load workspaces.');
      return res.data ?? [];
    },
  });

  const switchOrg = useMutation({
    mutationFn: async (organizationId: string) => {
      const res = await expoAuthClient.organization.setActive({ organizationId });
      if (res.error) throw new Error(res.error.message ?? 'Could not switch workspace.');
    },
    onSuccess: async () => {
      refetchSession();
      // Every tenant query is scoped to the active organization.
      await queryClient.invalidateQueries();
    },
  });

  const deleteAccount = trpc.auth.deleteAccount.useMutation({
    onSuccess: async () => {
      await signOut().catch(() => {});
      queryClient.clear();
      router.replace('/sign-in');
    },
  });

  function confirmDelete() {
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your login. If you run a workspace on your own, it is closed: billing stops and its booking page stops taking bookings. Booking and invoice records are kept for tax purposes. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () => deleteAccount.mutate({ confirm: 'DELETE' }),
        },
      ],
    );
  }

  // Booking alerts: re-read the OS permission whenever the screen is shown
  // (the user may have changed it in the phone's settings meanwhile).
  const registerPush = trpc.notifications.registerPushToken.useMutation();
  const unregisterPush = trpc.notifications.unregisterPushToken.useMutation();
  const [alerts, setAlerts] = useState<PushPermission | null>(null);
  useFocusEffect(
    useCallback(() => {
      void pushPermission().then(setAlerts);
    }, []),
  );
  async function turnOnAlerts() {
    if (alerts === 'denied') {
      await Linking.openSettings();
      return;
    }
    const result = await enablePushFromSettings((token) =>
      registerPush.mutateAsync({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android' }),
    ).catch(() => 'denied' as const);
    setAlerts(result);
  }

  async function onSignOut() {
    await signOutAndReset(queryClient, (token) => unregisterPush.mutateAsync({ token }));
    router.replace('/sign-in');
  }

  const activeOrgId = membership.data?.organizationId;
  const orgs = organizations.data ?? [];

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerClassName="px-6 pt-20 pb-12">
      <ResponsiveContent>
        <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono">Settings</Text>
        <Text className="text-3xl font-semibold text-ink mt-1">Account</Text>

        <View className="bg-surface border border-border rounded-xl p-4 mt-7">
          <Text className="text-xs text-ink-mute uppercase tracking-wider">Signed in as</Text>
          <Text className="text-sm text-ink mt-1">{session?.user.email}</Text>
          {membership.data ? (
            <Text className="text-xs text-ink-mute mt-1">
              {ROLE_LABEL[membership.data.role] ?? membership.data.role} of the active workspace
            </Text>
          ) : null}
          <Text className="text-xs text-ink-mute mt-1">
            Manage workspace settings from the web app.
          </Text>
        </View>

        <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono mt-8 mb-2">
          Workspace
        </Text>
        <View className="bg-surface border border-border rounded-xl overflow-hidden">
          {organizations.isLoading ? (
            <Text className="text-sm text-ink-mute p-4">Loading…</Text>
          ) : organizations.error ? (
            <Text className="text-sm text-danger p-4">{errorMessage(organizations.error)}</Text>
          ) : orgs.length === 0 ? (
            <Text className="text-sm text-ink-mute p-4">No workspaces yet.</Text>
          ) : (
            orgs.map((org, i) => {
              const active = org.id === activeOrgId;
              const switching = switchOrg.isPending && switchOrg.variables === org.id;
              return (
                <Pressable
                  key={org.id}
                  disabled={active || switchOrg.isPending}
                  onPress={() => switchOrg.mutate(org.id)}
                  className={`flex-row items-center justify-between px-4 py-3 ${
                    i > 0 ? 'border-t border-border' : ''
                  }`}
                >
                  <View className="flex-shrink">
                    <Text className="text-sm font-medium text-ink">{org.name}</Text>
                    <Text className="text-xs text-ink-mute font-mono">/{org.slug}</Text>
                  </View>
                  <Text className={`text-xs font-mono ${active ? 'text-accent' : 'text-ink-mute'}`}>
                    {active ? 'Active' : switching ? 'Switching…' : 'Switch'}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>
        {switchOrg.error ? (
          <Text className="text-sm text-danger mt-2">{errorMessage(switchOrg.error)}</Text>
        ) : null}

        <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono mt-8 mb-2">
          Booking alerts
        </Text>
        <View className="bg-surface border border-border rounded-xl p-4">
          <Text className="text-sm text-ink">
            {alerts === 'granted'
              ? 'On: you get a notification for new bookings, cancellations and reschedule requests.'
              : alerts === 'unavailable'
                ? 'Notifications need a real phone or tablet.'
                : 'Off: turn them on to hear about new bookings and cancellations straight away.'}
          </Text>
          {alerts && alerts !== 'granted' && alerts !== 'unavailable' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void turnOnAlerts()}
              className="bg-ink rounded-md py-3 mt-3 active:opacity-90"
            >
              <Text className="text-bg text-center font-medium">
                {alerts === 'denied' ? 'Open phone settings' : 'Turn on booking alerts'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => void onSignOut()}
          className="bg-surface border border-border rounded-md py-3.5 mt-8 active:opacity-90"
        >
          <Text className="text-ink text-center font-medium">Sign out</Text>
        </Pressable>

        <Text className="text-xs text-ink-mute uppercase tracking-wider font-mono mt-8 mb-2">
          Help & legal
        </Text>
        <View className="bg-surface border border-border rounded-xl overflow-hidden">
          {(
            [
              ['Privacy policy', LEGAL_URLS.privacy],
              ['Terms of service', LEGAL_URLS.terms],
              ['Cancellation & refunds', LEGAL_URLS.cancellation],
              ['Help & support', SUPPORT_URL],
            ] as const
          ).map(([label, url], i) => (
            <Pressable
              key={url}
              accessibilityRole="link"
              onPress={() => WebBrowser.openBrowserAsync(url)}
              className={`flex-row items-center justify-between px-4 py-3 ${
                i > 0 ? 'border-t border-border' : ''
              }`}
            >
              <Text className="text-sm text-ink">{label}</Text>
              <Text className="text-xs text-ink-mute font-mono">↗</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={confirmDelete}
          disabled={deleteAccount.isPending}
          className="border border-danger rounded-md py-3.5 mt-8 active:opacity-90"
        >
          <Text className="text-danger text-center font-medium">
            {deleteAccount.isPending ? 'Deleting…' : 'Delete account'}
          </Text>
        </Pressable>
        {deleteAccount.error ? (
          <Text className="text-sm text-danger mt-2">{errorMessage(deleteAccount.error)}</Text>
        ) : null}
      </ResponsiveContent>
    </ScrollView>
  );
}
