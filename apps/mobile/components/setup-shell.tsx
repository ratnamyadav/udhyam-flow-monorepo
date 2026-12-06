import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUTTER } from '@/components/screen';
import { Text } from '@/components/text';
import { Button, Notice } from '@/components/ui';
import { SETUP_STEPS, type SetupStep } from '@/lib/setup';
import { colors } from '@/lib/theme';

type Action = {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
};

// Side-by-side form + preview only when both get real room: the form keeps
// at least a phone's width (520) beside the 400pt preview. Below this the
// preview stacks inside the form instead of squeezing it.
export const SETUP_SIDE_BY_SIDE_MIN = 960;

export function useSetupSideBySide() {
  return useWindowDimensions().width >= SETUP_SIDE_BY_SIDE_MIN;
}

// Frame for every setup step: back + progress on top, one column on phones
// and tablets in portrait with the actions pinned above the keyboard; on wide
// windows the live booking-page preview sits beside the form.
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
  /** Shown beside the form on wide windows; steps place it inline otherwise. */
  preview?: ReactNode;
  primary: Action;
  secondary?: Action;
  error?: string | null;
  canGoBack?: boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sideBySide = useSetupSideBySide();
  const index = step === 'Done' ? SETUP_STEPS.length : SETUP_STEPS.indexOf(step);
  const showBack = canGoBack && router.canGoBack();

  const form = (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{
        paddingHorizontal: sideBySide ? 48 : GUTTER,
        paddingTop: sideBySide ? 32 : 8,
        paddingBottom: 32,
      }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View
        style={{ width: '100%', maxWidth: 520, alignSelf: sideBySide ? 'flex-start' : 'center' }}
      >
        <Text accessibilityRole="header" className="text-3xl font-display font-bold text-ink">
          {title}
        </Text>
        {subtitle ? <Text className="text-base text-ink-mute mt-2">{subtitle}</Text> : null}
        <View className="mt-7">{children}</View>
      </View>
    </ScrollView>
  );

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-bg"
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View
        style={{ paddingTop: insets.top + 4, paddingLeft: insets.left, paddingRight: insets.right }}
        className="px-2 pb-2 flex-row items-center gap-2"
      >
        <View className="w-11 h-11">
          {showBack ? (
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={4}
              className="w-11 h-11 items-center justify-center rounded-full active:bg-surface-mute"
            >
              <Feather name="chevron-left" size={26} color={colors.ink} />
            </Pressable>
          ) : null}
        </View>
        {step === 'Done' ? (
          <View className="flex-1" />
        ) : (
          <Progress index={index} labelled={sideBySide} />
        )}
        <View className="w-11" />
      </View>

      <View className="flex-1" style={{ paddingLeft: insets.left, paddingRight: insets.right }}>
        {sideBySide ? (
          <View className="flex-1 flex-row">
            <View className="flex-1">{form}</View>
            {preview ? (
              <View className="w-[400px] bg-surface-mute border-l border-border px-10 justify-center">
                <Text className="text-sm text-ink-mute mb-3">What customers will see</Text>
                {preview}
              </View>
            ) : null}
          </View>
        ) : (
          form
        )}
      </View>

      <View
        style={{
          paddingBottom: Math.max(insets.bottom, 12),
          paddingLeft: insets.left + GUTTER,
          paddingRight: insets.right + GUTTER,
        }}
        className="border-t border-border bg-bg pt-3"
      >
        <View style={{ width: '100%', maxWidth: sideBySide ? 720 : 520, alignSelf: 'center' }}>
          {error ? (
            <View className="mb-3">
              <Notice tone="danger">{error}</Notice>
            </View>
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
                className={`text-xs mt-2 ${i === index ? 'text-ink font-semibold' : 'text-ink-mute'}`}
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
