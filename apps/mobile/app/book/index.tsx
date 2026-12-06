import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import { Button, TextField } from '@/components/ui';
import { parseWorkspaceCode } from '../../lib/booking-link';

// Entry point for the customer booking flow: paste the booking link the
// business shared (or just the last part of it) and go to its booking page.
export default function BookEntryScreen() {
  const router = useRouter();
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);

  const slug = parseWorkspaceCode(link);
  const valid = /^[a-z0-9-]+$/.test(slug) && slug.length >= 2;

  function go() {
    if (!valid) {
      setError('Paste the whole booking link, like udyamflow.com/book/patel-clinic.');
      return;
    }
    router.push(`/book/${slug}`);
  }

  return (
    <Screen width="form" header={<ScreenHeader back backHref="/sign-in" backLabel="Back" />}>
      <Text accessibilityRole="header" className="text-3xl font-display font-bold text-ink">
        Where are you booking?
      </Text>
      <Text className="text-base text-ink-mute mt-2">
        Paste the booking link the clinic, salon or court sent you.
      </Text>

      <View className="mt-7">
        <TextField
          label="Booking link"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
          returnKeyType="go"
          onSubmitEditing={go}
          placeholder="udyamflow.com/book/patel-clinic"
          value={link}
          error={error}
          onChangeText={(v) => {
            setLink(v);
            setError(null);
          }}
        />
      </View>

      <View className="mt-5">
        <Button tone="primary" label="Continue" disabled={!link.trim()} onPress={go} />
      </View>
    </Screen>
  );
}
