import Feather from '@expo/vector-icons/Feather';
import { ACCENT_PRESETS, type AccentPreset, readableTextOn } from '@udyamflow/tokens';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BookingPreview } from '@/components/booking-preview';
import { useWindowClass } from '@/components/responsive';
import { SetupShell } from '@/components/setup-shell';
import { Field } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { initialsFor, paletteFor, parseHex, useSetup } from '@/lib/setup';

const PRESETS: AccentPreset[] = [
  ...ACCENT_PRESETS,
  {
    id: 'ink',
    label: 'Classic ink',
    accent: '#1a1815',
    accentSoft: '#f5f4f0',
    accentInk: '#1a1815',
  },
];

export default function SetupBrand() {
  const router = useRouter();
  const { state, patch } = useSetup();
  const expanded = useWindowClass() === 'expanded';
  const [hex, setHex] = useState('');
  const hexInvalid = hex.trim().length > 0 && !parseHex(hex);
  const preview = <BookingPreview {...state} />;

  return (
    <SetupShell
      step="Look"
      title="Make it yours"
      subtitle="Pick the letters for your badge and a color for buttons and highlights. You can upload a logo later on the web."
      preview={preview}
      primary={{ label: 'Continue', onPress: () => router.push('/setup/location') }}
    >
      <View className="gap-7">
        {/* Phones see the result right here, above the controls. */}
        {expanded ? null : preview}

        <Field
          label="Badge letters"
          value={state.logoText}
          placeholder={initialsFor(state.business) || 'PF'}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={4}
          hint="Up to 4 letters, shown on your color."
          onChangeText={(text) => patch({ logoText: text.toUpperCase(), logoEdited: true })}
        />

        <View>
          <Text className="text-[11px] uppercase tracking-wider text-ink-mute font-mono mb-2">
            Color
          </Text>
          <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-3">
            {PRESETS.map((p) => {
              const on = p.accent.toLowerCase() === state.accent.toLowerCase();
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="radio"
                  accessibilityLabel={p.label}
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    haptic.tap();
                    setHex('');
                    patch({ accent: p.accent, accentSoft: p.accentSoft, accentInk: p.accentInk });
                  }}
                  hitSlop={4}
                  className={`w-12 h-12 rounded-full items-center justify-center border-2 ${
                    on ? 'border-ink' : 'border-transparent'
                  }`}
                >
                  <View
                    style={{ backgroundColor: p.accent }}
                    className="w-10 h-10 rounded-full items-center justify-center"
                  >
                    {on ? (
                      <Feather name="check" size={18} color={readableTextOn(p.accent)} />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Field
          label="Or your own color"
          value={hex}
          placeholder="#0f766e"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={7}
          hint={
            hexInvalid
              ? 'Enter a 6-digit hex color, like #0f766e.'
              : 'A hex code from your logo or signboard. We pick matching shades.'
          }
          onChangeText={(text) => {
            setHex(text);
            const parsed = parseHex(text);
            if (parsed) patch(paletteFor(parsed));
          }}
        />
      </View>
    </SetupShell>
  );
}
