import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { EmailCodeForm } from '@/components/email-code-form';
import { Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import { TextButton } from '@/components/ui';
import { LEGAL_URLS } from '@/lib/env';

export default function SignUpScreen() {
  const router = useRouter();

  return (
    <Screen
      width="form"
      header={<ScreenHeader back backHref="/sign-in" backLabel="Back to sign in" />}
    >
      <Text accessibilityRole="header" className="text-3xl font-display font-bold text-ink">
        Create your account
      </Text>
      <Text className="text-lg text-ink-mute mt-1 mb-7">Free for 6 months. No card required.</Text>

      {/* A brand-new account has no business yet: set it up right here.
          Setup forwards to the app if the email already belongs to one. */}
      <EmailCodeForm
        askName
        submitLabel="Create account"
        onSignedIn={() => router.replace('/setup')}
      />

      <Text className="text-sm text-ink-mute text-center mt-4">
        By creating an account you agree to our{' '}
        <Text
          accessibilityRole="link"
          className="text-ink underline"
          onPress={() => void WebBrowser.openBrowserAsync(LEGAL_URLS.terms)}
        >
          Terms
        </Text>{' '}
        and{' '}
        <Text
          accessibilityRole="link"
          className="text-ink underline"
          onPress={() => void WebBrowser.openBrowserAsync(LEGAL_URLS.privacy)}
        >
          Privacy Policy
        </Text>
        .
      </Text>

      <View className="flex-row flex-wrap items-center justify-center mt-4">
        <Text className="text-sm text-ink-mute">Already have an account? </Text>
        <TextButton label="Sign in" onPress={() => router.replace('/sign-in')} />
      </View>
    </Screen>
  );
}
