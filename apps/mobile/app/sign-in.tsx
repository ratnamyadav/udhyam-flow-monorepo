import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { EmailCodeForm } from '@/components/email-code-form';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button, Card, TextButton } from '@/components/ui';
import { useSession } from '@/lib/auth';

export default function SignInScreen() {
  // Already signed in (or the session arrived after the (app) guard bounced
  // us back here while it was still refreshing): go to the app.
  const { data: session } = useSession();
  const router = useRouter();
  if (session) return <Redirect href="/(app)" />;

  return (
    <Screen width="form" centered>
      <Text accessibilityRole="header" className="text-3xl font-display font-bold text-ink">
        UdyamFlow
      </Text>
      <Text className="text-lg text-ink-mute mt-1 mb-2">Sign in to your appointment book</Text>
      <Text className="text-sm text-ink-mute mb-7">
        We'll email you a code, no password needed. New here? The same code creates your account.
      </Text>

      {/* The (app) layout sends users without a business to /no-organization. */}
      <EmailCodeForm submitLabel="Sign in" onSignedIn={() => router.replace('/(app)')} />

      <View className="flex-row flex-wrap items-center justify-center mt-4">
        <Text className="text-sm text-ink-mute">Setting up a new business? </Text>
        <TextButton label="Create an account" onPress={() => router.push('/sign-up')} />
      </View>

      <View className="mt-8">
        <Card>
          <Text className="text-base font-semibold text-ink">Booking an appointment?</Text>
          <Text className="text-sm text-ink-mute mt-1">
            You don't need an account to book with a clinic, salon or court.
          </Text>
          <View className="mt-3">
            <Button
              label="Book an appointment"
              icon="calendar"
              onPress={() => router.push('/book')}
            />
          </View>
        </Card>
      </View>
    </Screen>
  );
}
