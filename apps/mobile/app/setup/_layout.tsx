import { Redirect, Stack } from 'expo-router';
import { LoadingScreen } from '@/components/ui';
import { useSession } from '@/lib/auth';
import { SetupProvider } from '@/lib/setup';
import { colors } from '@/lib/theme';

// Workspace setup on phone and tablet. Each step is its own screen so the
// native back gesture / Android back button move between steps; the answers
// live in SetupProvider until the workspace is created.
export default function SetupLayout() {
  const { data: session, isPending } = useSession();

  if (isPending) return <LoadingScreen />;
  if (!session) return <Redirect href="/sign-in" />;

  return (
    <SetupProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        {/* Once the workspace exists there's nothing to go back to. */}
        <Stack.Screen name="team" options={{ gestureEnabled: false }} />
        <Stack.Screen name="done" options={{ gestureEnabled: false }} />
      </Stack>
    </SetupProvider>
  );
}
