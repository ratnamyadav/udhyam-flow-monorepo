import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowClass } from '@/components/responsive';
import { Button } from '@/components/ui';
import { SETUP_STEPS, type SetupStep } from '@/lib/setup';

type Action = {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
};

// Frame for every setup step. Phones get one column with the actions pinned
// above the keyboard; on tablets and unfolded foldables (expanded windows)
// the live booking-page preview sits beside the form for the whole flow.
export function SetupShell({
  step,
  title,
  subtitle,
  children,
  preview,
  primary,
  secondary,
  error,
  canGoBack = true,
}: {
  step: SetupStep | 'Done';
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Shown beside the form on expanded windows; steps place it inline otherwise. */
  preview?: ReactNode;
  primary: Action;
  secondary?: Action;
  error?: string | null;
  canGoBack?: boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const expanded = useWindowClass() === 'expanded';
  const index = step === 'Done' ? SETUP_STEPS.length : SETUP_STEPS.indexOf(step);
  const showBack = canGoBack && router.canGoBack();

  const form = (
    <ScrollView
      className="flex-1"
      contentContainerClassName={expanded ? 'px-12 py-10' : 'px-6 pt-4 pb-8'}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ width: '100%', maxWidth: 520, alignSelf: expanded ? 'flex-start' : 'center' }}>
        <Text accessibilityRole="header" className="text-3xl font-semibold text-ink">
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-base text-ink-mute mt-2 leading-relaxed">{subtitle}</Text>
        ) : null}
        <View className="mt-7">{children}</View>
      </View>
    </ScrollView>
  );

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-bg"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={{ paddingTop: insets.top + 8 }}
        className="px-4 pb-2 flex-row items-center gap-2"
      >
        <View className="w-11 h-11">
          {showBack ? (
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              className="w-11 h-11 items-center justify-center rounded-full active:bg-surface-mute"
            >
              <Feather name="chevron-left" size={24} color="#1a1815" />
            </Pressable>
          ) : null}
        </View>
        {step === 'Done' ? null : <Progress index={index} labelled={expanded} />}
        <View className="w-11" />
      </View>

      {expanded ? (
        <View className="flex-1 flex-row">
          <View className="flex-1">{form}</View>
          {preview ? (
            <View className="w-[400px] bg-surface-mute border-l border-border px-10 justify-center">
              <Text className="text-xs text-ink-mute mb-3">What customers will see</Text>
              {preview}
            </View>
          ) : null}
        </View>
      ) : (
        form
      )}

      <View
        style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        className="border-t border-border bg-bg px-6 pt-3"
      >
        <View style={{ width: '100%', maxWidth: expanded ? 720 : 520, alignSelf: 'center' }}>
          {error ? (
            <Text accessibilityLiveRegion="polite" className="text-sm text-danger mb-3">
              {error}
            </Text>
          ) : null}
          <View className="flex-row gap-3">
            {secondary ? (
              <View className="flex-1">
                <Button
                  label={secondary.label}
                  onPress={secondary.onPress}
                  disabled={secondary.disabled}
                />
              </View>
            ) : null}
            <View className="flex-1">
              <Button
                tone="primary"
                label={primary.label}
                onPress={primary.onPress}
                busy={primary.busy}
                disabled={primary.disabled}
              />
            </View>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

// Five short bars — this is a real sequence, so position is the information.
function Progress({ index, labelled }: { index: number; labelled: boolean }) {
  const total = SETUP_STEPS.length;
  return (
    <View
      className="flex-1"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${index + 1} of ${total}: ${SETUP_STEPS[index]}`}
      accessibilityValue={{ min: 1, max: total, now: index + 1 }}
    >
      <View className="flex-row gap-1.5">
        {SETUP_STEPS.map((name, i) => (
          <View key={name} className="flex-1">
            <View className={`h-1 rounded-full ${i <= index ? 'bg-ink' : 'bg-border'}`} />
            {labelled ? (
              <Text
                className={`text-xs mt-2 ${i === index ? 'text-ink font-medium' : 'text-ink-mute'}`}
              >
                {name}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {labelled ? null : (
        <Text className="text-xs text-ink-mute mt-2 text-center">
          Step {index + 1} of {total}
        </Text>
      )}
    </View>
  );
}
