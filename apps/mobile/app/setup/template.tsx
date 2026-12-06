import { PROFESSIONS, TEMPLATES } from '@udyamflow/tokens';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { useWindowClass } from '@/components/responsive';
import { SetupShell } from '@/components/setup-shell';
import { Text } from '@/components/text';
import { haptic } from '@/lib/haptics';
import { useSetup } from '@/lib/setup';

export default function SetupTemplate() {
  const router = useRouter();
  const { state, patch } = useSetup();
  // Two columns once there's room (large phones in landscape, tablets).
  const twoUp = useWindowClass() !== 'compact';

  return (
    <SetupShell
      step="Bookings"
      title="What do customers book?"
      subtitle="This sets the words on your booking page and the default appointment length. You can change it later."
      preview={<BookingPreview {...state} />}
      primary={{ label: 'Continue', onPress: () => router.push('/setup/brand') }}
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="What customers book"
        className="flex-row flex-wrap -m-1.5"
      >
        {TEMPLATES.map((t) => {
          const on = state.templateId === t.id;
          const profession = PROFESSIONS[t.id];
          return (
            <View key={t.id} className={`p-1.5 ${twoUp ? 'w-1/2' : 'w-full'}`}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${t.title}. ${t.tagline}`}
                onPress={() => {
                  haptic.tap();
                  patch({ templateId: t.id });
                }}
                className={`min-h-11 flex-row gap-3 rounded-container border p-4 active:opacity-90 ${
                  on ? 'bg-surface border-ink' : 'bg-surface border-border-strong'
                }`}
                style={on ? { borderWidth: 2, padding: 15 } : undefined}
              >
                <View className="w-10 h-10 rounded-control bg-surface-mute items-center justify-center">
                  <Text className="text-base text-ink">{profession.icon}</Text>
                </View>
                <View className="flex-1">
                  <Text className="text-base font-semibold text-ink">{t.title}</Text>
                  <Text className="text-sm text-ink-mute mt-0.5">{t.tagline}</Text>
                  <Text className="text-sm text-ink-mute mt-2">
                    {profession.slotDuration}-minute {profession.slotLabel.toLowerCase()}s with a{' '}
                    {profession.resourceLabel.toLowerCase()}
                  </Text>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </SetupShell>
  );
}
