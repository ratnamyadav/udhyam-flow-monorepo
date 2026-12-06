import { Redirect, useRouter } from 'expo-router';
import { useRef } from 'react';
import { type TextInput as RNTextInput, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { SetupShell } from '@/components/setup-shell';
import { TextField } from '@/components/ui';
import { AUTH_URL } from '@/lib/env';
import { initialsFor, isValidSlug, slugify, useSetup } from '@/lib/setup';
import { trpc } from '@/lib/trpc';

const HOST = AUTH_URL.replace(/^https?:\/\//, '');

export default function SetupBusiness() {
  const router = useRouter();
  const { state, patch } = useSetup();
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    retry: false,
    meta: { handlesNoOrganization: true },
  });

  const slugRef = useRef<RNTextInput>(null);

  // Already part of a business (set up on the web, or invited): nothing to do.
  if (membership.data && !state.organizationId) return <Redirect href="/(app)" />;

  const nameOk = state.business.trim().length >= 2;
  const slugOk = isValidSlug(state.slug);
  const slugHint = state.slugError
    ? state.slugError
    : state.slug && !slugOk
      ? 'Use at least 2 lowercase letters or numbers, with single dashes between words.'
      : 'Lowercase letters, numbers and dashes. You can share this anywhere.';

  return (
    <SetupShell
      step="Business"
      title="Name your business"
      subtitle="This is what customers see when they book with you."
      canGoBack
      preview={<BookingPreview {...state} />}
      primary={{
        label: 'Continue',
        disabled: !nameOk || !slugOk,
        onPress: () => router.push('/setup/template'),
      }}
    >
      <View className="gap-6">
        <TextField
          label="Business name"
          value={state.business}
          placeholder="e.g. Patel Family Clinic"
          autoCapitalize="words"
          autoComplete="organization"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => slugRef.current?.focus()}
          maxLength={120}
          onChangeText={(business) =>
            patch({
              business,
              ...(state.slugEdited ? {} : { slug: slugify(business), slugError: undefined }),
              ...(state.logoEdited ? {} : { logoText: initialsFor(business) }),
            })
          }
        />

        <TextField
          ref={slugRef}
          label="Booking link"
          prefix={`${HOST}/book/`}
          accessibilityHint={`${HOST}/book/ followed by this name`}
          value={state.slug}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={60}
          placeholder="your-business"
          error={state.slugError ?? (state.slug && !slugOk ? slugHint : null)}
          hint={slugHint}
          returnKeyType="next"
          onSubmitEditing={() => nameOk && slugOk && router.push('/setup/template')}
          // Keep a trailing dash while typing; tidy it up on blur.
          onChangeText={(raw) =>
            patch({
              slug: raw
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+/, ''),
              slugEdited: true,
              slugError: undefined,
            })
          }
          onBlur={() => patch({ slug: slugify(state.slug) })}
        />
      </View>
    </SetupShell>
  );
}
