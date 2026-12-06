import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Linking, Modal, View } from 'react-native';
import { ChangeEmailSheet } from '@/components/change-email-sheet';
import { confirm, useToast } from '@/components/feedback';
import { usePushPermission } from '@/components/push-prompt';
import { Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  ListRow,
  Notice,
  SectionLabel,
  SkeletonRows,
  TextButton,
  TextField,
} from '@/components/ui';
import { expoAuthClient, signOut, useSession } from '@/lib/auth';
import { AUTH_URL, LEGAL_URLS, SUPPORT_URL } from '@/lib/env';
import { haptic } from '@/lib/haptics';
import { useEnablePush } from '@/lib/push';
import { signOutAndReset } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useSwitchWorkspace } from '@/lib/workspace';
import { errorMessage, trpc } from '../../lib/trpc';

const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Team member',
};
const HOST = AUTH_URL.replace(/^https?:\/\//, '');

export default function SettingsScreen() {
  const { data: session, refetch: refetchSession } = useSession();
  const [changingEmail, setChangingEmail] = useState(false);
  const router = useRouter();
  const toast = useToast();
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
      if (res.error) throw new Error("Couldn't load your businesses.");
      return res.data ?? [];
    },
  });

  const switchOrg = useSwitchWorkspace();

  const [deleting, setDeleting] = useState(false);
  const deleteAccount = trpc.auth.deleteAccount.useMutation({
    onSuccess: async () => {
      setDeleting(false);
      await signOut().catch(() => {});
      queryClient.clear();
      router.replace('/sign-in');
    },
  });
  const isOwner = membership.data?.role === 'owner';

  async function startDelete() {
    haptic.warning();
    const ok = await confirm({
      title: 'Delete your account?',
      message:
        'This permanently deletes your login. If you run a business on your own, it is closed: billing stops and its booking page stops taking bookings. Booking and invoice records are kept for tax purposes. This cannot be undone.',
      confirmLabel: isOwner ? 'Continue' : 'Delete account',
      cancelLabel: 'Keep account',
      destructive: true,
    });
    if (!ok) return;
    // Owners close a business with this, so they confirm a second time by typing.
    if (isOwner) setDeleting(true);
    else deleteAccount.mutate({ confirm: 'DELETE' });
  }

  // Booking alerts: the OS permission is re-read whenever the screen is shown
  // (it may have been changed in the phone's settings meanwhile).
  const unregisterPush = trpc.notifications.unregisterPushToken.useMutation();
  const enablePush = useEnablePush();
  const [alerts, setAlerts] = usePushPermission();
  const [enabling, setEnabling] = useState(false);
  async function turnOnAlerts() {
    if (alerts === 'denied') {
      await Linking.openSettings();
      return;
    }
    setEnabling(true);
    const result = await enablePush().catch(() => 'denied' as const);
    setEnabling(false);
    setAlerts(result);
    if (result === 'granted') toast.success('Booking alerts on');
  }

  async function onSignOut() {
    await signOutAndReset(queryClient, (token) => unregisterPush.mutateAsync({ token }));
    router.replace('/sign-in');
  }

  const activeOrgId = membership.data?.organizationId;
  const orgs = organizations.data ?? [];

  return (
    <Screen>
      <ScreenHeader large title="Settings" />

      <Card>
        <Text className="text-sm text-ink-mute">Signed in as</Text>
        <Text className="text-base text-ink font-medium">{session?.user.email}</Text>
        <View className="items-start">
          <TextButton label="Change email" onPress={() => setChangingEmail(true)} />
        </View>
        {membership.data ? (
          <Text className="text-sm text-ink-mute mt-1">
            {ROLE_LABEL[membership.data.role] ?? 'Team member'} at{' '}
            {membership.data.organizationName}
          </Text>
        ) : null}
        <Text className="text-sm text-ink-mute mt-2">
          Services, hours, payments and your booking page are managed on the web.
        </Text>
      </Card>

      <SectionLabel>{orgs.length > 1 ? 'Your businesses' : 'Your business'}</SectionLabel>
      {organizations.isLoading ? (
        <SkeletonRows count={1} />
      ) : organizations.error ? (
        <ErrorState
          message={errorMessage(organizations.error, "Couldn't load your businesses.")}
          onRetry={() => void organizations.refetch()}
          retrying={organizations.isFetching}
        />
      ) : orgs.length === 0 ? (
        <Card>
          <Text className="text-sm text-ink-mute">You're not part of a business yet.</Text>
        </Card>
      ) : (
        <Card padded={false}>
          {orgs.map((org, i) => {
            const active = org.id === activeOrgId;
            const switching = switchOrg.isPending && switchOrg.variables === org.id;
            return (
              <ListRow
                key={org.id}
                divider={i > 0}
                title={org.name}
                subtitle={`${HOST}/book/${org.slug}`}
                chevron={false}
                accessibilityLabel={`${org.name}${active ? ', current business' : ''}`}
                accessibilityHint={active ? undefined : 'Switches to this business'}
                right={
                  active ? (
                    <Badge label="Current" tone="success" />
                  ) : (
                    <Text className="text-sm font-medium text-ink">
                      {switching ? 'Switching…' : 'Switch'}
                    </Text>
                  )
                }
                onPress={
                  active || switchOrg.isPending
                    ? undefined
                    : () =>
                        switchOrg.mutate(org.id, {
                          onSuccess: () => toast.success(`Switched to ${org.name}`),
                        })
                }
              />
            );
          })}
        </Card>
      )}
      {switchOrg.error ? (
        <View className="mt-2">
          <Notice tone="danger">
            {errorMessage(switchOrg.error, "Couldn't switch business.")}
          </Notice>
        </View>
      ) : null}

      <SectionLabel>Booking alerts</SectionLabel>
      <Card>
        <View className="flex-row items-start gap-3">
          <Feather
            name={alerts === 'granted' ? 'bell' : 'bell-off'}
            size={20}
            color={alerts === 'granted' ? colors.success : colors.inkMute}
            style={{ marginTop: 2 }}
          />
          <Text className="text-base text-ink flex-1" accessibilityLiveRegion="polite">
            {alerts === 'granted'
              ? 'On. This phone gets a notification for new bookings, cancellations and reschedule requests.'
              : alerts === 'unavailable'
                ? 'Alerts need a real phone or tablet.'
                : alerts === 'denied'
                  ? 'Off in your phone settings. Turn notifications on for UdyamFlow to hear about new bookings.'
                  : 'Off. Turn them on to hear about new bookings and cancellations straight away.'}
          </Text>
        </View>
        {alerts && alerts !== 'granted' && alerts !== 'unavailable' ? (
          <View className="mt-4">
            <Button
              tone="primary"
              icon={alerts === 'denied' ? 'settings' : 'bell'}
              label={alerts === 'denied' ? 'Open phone settings' : 'Turn on booking alerts'}
              busy={enabling}
              onPress={() => void turnOnAlerts()}
            />
          </View>
        ) : null}
      </Card>

      <SectionLabel>Help and legal</SectionLabel>
      <Card padded={false}>
        {(
          [
            ['Help and support', SUPPORT_URL],
            ['Privacy policy', LEGAL_URLS.privacy],
            ['Terms of service', LEGAL_URLS.terms],
            ['Cancellations and refunds', LEGAL_URLS.cancellation],
          ] as const
        ).map(([label, url], i) => (
          <ListRow
            key={url}
            divider={i > 0}
            role="link"
            title={label}
            accessibilityHint="Opens in the browser"
            chevron={false}
            right={<Feather name="external-link" size={18} color={colors.inkSoft} />}
            onPress={() => void WebBrowser.openBrowserAsync(url)}
          />
        ))}
      </Card>

      <View className="mt-8 gap-3">
        <Button label="Sign out" icon="log-out" onPress={() => void onSignOut()} />
        <Button
          tone="danger"
          label="Delete account"
          busy={deleteAccount.isPending && !deleting}
          busyLabel="Deleting…"
          onPress={() => void startDelete()}
        />
      </View>
      {deleteAccount.error && !deleting ? (
        <View className="mt-2">
          <Notice tone="danger">{errorMessage(deleteAccount.error)}</Notice>
        </View>
      ) : null}

      <ChangeEmailSheet
        visible={changingEmail}
        currentEmail={session?.user.email ?? ''}
        onClose={() => setChangingEmail(false)}
        onChanged={(email) => {
          setChangingEmail(false);
          void refetchSession();
          toast.success(`Email changed. Sign in with ${email} from now on`);
        }}
      />

      <TypedDeleteSheet
        visible={deleting}
        business={membership.data?.organizationName ?? 'your business'}
        busy={deleteAccount.isPending}
        error={deleteAccount.error ? errorMessage(deleteAccount.error) : null}
        onCancel={() => {
          setDeleting(false);
          deleteAccount.reset();
        }}
        onConfirm={() => deleteAccount.mutate({ confirm: 'DELETE' })}
      />
    </Screen>
  );
}

// Second confirmation for owners: type DELETE.
function TypedDeleteSheet({
  visible,
  business,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  business: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState('');
  const ok = typed.trim().toUpperCase() === 'DELETE';
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onCancel}
      onDismiss={() => setTyped('')}
    >
      <Screen width="form">
        <Text accessibilityRole="header" className="text-2xl font-display font-semibold text-ink">
          Delete your account and close {business}?
        </Text>
        <Text className="text-base text-ink-mute mt-2">
          Your booking page stops taking bookings and billing stops. Type DELETE to confirm.
        </Text>
        <View className="mt-6">
          <TextField
            label="Type DELETE"
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => ok && onConfirm()}
          />
        </View>
        {error ? (
          <View className="mt-4">
            <Notice tone="danger">{error}</Notice>
          </View>
        ) : null}
        <View className="mt-6 gap-3">
          <Button
            tone="danger"
            label="Delete account"
            busy={busy}
            busyLabel="Deleting…"
            disabled={!ok}
            onPress={onConfirm}
          />
          <Button label="Keep account" onPress={onCancel} disabled={busy} />
        </View>
      </Screen>
    </Modal>
  );
}
