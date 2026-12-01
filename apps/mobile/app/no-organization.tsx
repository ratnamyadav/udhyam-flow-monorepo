import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';
import { Button } from '@/components/ui';
import { signOut, useSession } from '@/lib/auth';
import { errorMessage, isNoOrganizationError, trpc } from '../lib/trpc';

// Shown when the signed-in user has no organization yet (tenant calls fail
// with PRECONDITION_FAILED). Setup runs in the app (app/setup); people who
// started on the web can come back and check again.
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
    <View className="flex-1 bg-bg px-6 justify-center">
      <ResponsiveContent variant="form">
        <Text accessibilityRole="header" className="text-3xl font-semibold text-ink">
          Set up your business
        </Text>
        <Text className="text-base text-ink-mute mt-3 leading-relaxed">
          {session.user.email} isn't part of a workspace yet. It takes about two minutes: your
          business name, what customers book, your colors and where you work.
        </Text>

        {otherError ? (
          <Text className="text-sm text-danger mt-4">{errorMessage(otherError)}</Text>
        ) : null}

        <View className="mt-8 gap-3">
          <Button tone="primary" label="Start setup" onPress={() => router.push('/setup')} />
          <Button
            label={membership.isFetching ? 'Checking…' : 'I set it up on the web'}
            busy={membership.isFetching}
            onPress={() => void membership.refetch()}
          />
        </View>
        <Text className="text-xs text-ink-mute mt-3 leading-relaxed">
          Invited by a team? Open the invitation email on this phone, or ask the owner to resend it.
        </Text>

        <Pressable
          onPress={async () => {
            await signOut();
            queryClient.clear();
            router.replace('/sign-in');
          }}
          accessibilityRole="button"
          hitSlop={8}
          className="mt-8 self-center py-2"
        >
          <Text className="text-sm text-ink-mute underline">Sign out</Text>
        </Pressable>
      </ResponsiveContent>
    </View>
  );
}
