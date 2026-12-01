import { Redirect, useRouter } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { SetupShell } from '@/components/setup-shell';
import { Field } from '@/components/ui';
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

  // Already part of a workspace (set up on the web, or invited): nothing to do.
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
        <Field
          label="Business name"
          value={state.business}
          placeholder="e.g. Patel Family Clinic"
          autoCapitalize="words"
          autoComplete="organization"
          returnKeyType="next"
          maxLength={120}
          onChangeText={(business) =>
            patch({
              business,
              ...(state.slugEdited ? {} : { slug: slugify(business), slugError: undefined }),
              ...(state.logoEdited ? {} : { logoText: initialsFor(business) }),
            })
          }
        />

        <View>
          <Text className="text-[11px] uppercase tracking-wider text-ink-mute font-mono mb-1">
            Booking link
          </Text>
          <View
            className={`flex-row items-center bg-surface border rounded-md pl-3 ${
              state.slugError ? 'border-danger' : 'border-border'
            }`}
          >
            <Text className="text-base text-ink-mute" numberOfLines={1}>
              {HOST}/book/
            </Text>
            <TextInput
              accessibilityLabel="Booking link"
              accessibilityHint={`${HOST}/book/ followed by this name`}
              value={state.slug}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={60}
              placeholder="your-business"
              placeholderTextColor="#8a857a"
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
              className="flex-1 text-base text-ink py-2.5 pr-3"
            />
          </View>
          <Text
            accessibilityLiveRegion="polite"
            className={`text-xs mt-1 ${state.slugError ? 'text-danger' : 'text-ink-mute'}`}
          >
            {slugHint}
          </Text>
        </View>
      </View>
    </SetupShell>
  );
}
