import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button, Card, Notice, TextButton } from '@/components/ui';
import { signOut, useSession } from '@/lib/auth';
import { errorMessage, isNoOrganizationError, trpc } from '../lib/trpc';

// Shown when the signed-in user isn't part of a business yet (tenant calls
// fail with PRECONDITION_FAILED). Owners set one up in the app; invited team
// members accept the invitation (a web link) and come back.
export default function NoOrganizationScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session, isPending } = useSession();
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    enabled: !!session,
    retry: false,
    meta: { handlesNoOrganization: true },
  });

  if (isPending) return null;
  if (!session) return <Redirect href="/sign-in" />;
  // Onboarding finished (the server falls back to the first membership).
  if (membership.data) return <Redirect href="/(app)" />;

  const otherError =
    membership.error && !isNoOrganizationError(membership.error) ? membership.error : null;

  return (
    <Screen width="form" centered>
      <Text accessibilityRole="header" className="text-3xl font-display font-bold text-ink">
        Set up your business
      </Text>
      <Text className="text-base text-ink-mute mt-3">
        {session.user.email} isn't part of a business on UdyamFlow yet. Setting one up takes about
        two minutes: your business name, what customers book, your colours and where you work.
      </Text>

      {otherError ? (
        <View className="mt-4">
          <Notice tone="danger">{errorMessage(otherError)}</Notice>
        </View>
      ) : null}

      <View className="mt-7 gap-3">
        <Button tone="primary" label="Set up my business" onPress={() => router.push('/setup')} />
      </View>

      <View className="mt-7">
        <Card>
          <Text className="text-base font-semibold text-ink">Joining someone's team?</Text>
          <Text className="text-sm text-ink-mute mt-1">
            Open the invitation email and tap the link. It opens in your browser: sign in there with{' '}
            {session.user.email} and accept. Then come back here and check again. No email? Ask the
            owner to invite this exact address.
          </Text>
          <View className="mt-4">
            <Button
              label="Check again"
              icon="refresh-cw"
              busy={membership.isFetching}
              busyLabel="Checking…"
              onPress={() => void membership.refetch()}
            />
          </View>
        </Card>
      </View>

      <View className="mt-6 items-center">
        <TextButton
          tone="mute"
          label="Sign out"
          onPress={async () => {
            await signOut();
            queryClient.clear();
            router.replace('/sign-in');
          }}
        />
      </View>
    </Screen>
  );
}
