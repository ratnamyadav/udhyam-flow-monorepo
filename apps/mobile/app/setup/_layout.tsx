import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/lib/auth';
import { SetupProvider } from '@/lib/setup';

// Workspace setup on phone and tablet. Each step is its own screen so the
// native back gesture / Android back button move between steps; the answers
// live in SetupProvider until the workspace is created.
export default function SetupLayout() {
  const { data: session, isPending } = useSession();

  if (isPending) {
    return (
      <View className="flex-1 bg-bg items-center justify-center">
        <ActivityIndicator color="#1a1815" />
      </View>
    );
  }
  if (!session) return <Redirect href="/sign-in" />;

  return (
    <SetupProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fbfaf8' } }}>
        {/* Once the workspace exists there's nothing to go back to. */}
        <Stack.Screen name="team" options={{ gestureEnabled: false }} />
        <Stack.Screen name="done" options={{ gestureEnabled: false }} />
      </Stack>
    </SetupProvider>
  );
}
