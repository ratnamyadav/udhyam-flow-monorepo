import { forwardRef, useMemo } from 'react';
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { fontsAvailable } from '@/lib/fonts';
import { colors, type FontWeight, fontFamily } from '@/lib/theme';

// Text with the identity fonts. A custom font's weights are separate font
// families on Android (fontWeight would synthesize a fake bold), so the weight
// utilities in `className` (font-medium, font-semibold, font-bold) and
// `font-display` are read here and turned into the matching family:
//   <Text className="text-2xl font-display font-semibold">  → Anek Latin 600
//   <Text className="text-sm font-medium">                  → Mukta 500
// Everything else in className passes through to NativeWind untouched.

const WEIGHTS: Record<string, FontWeight> = {
  'font-normal': 400,
  'font-medium': 500,
  'font-semibold': 600,
  'font-bold': 700,
};

function resolve(className: string | undefined) {
  let weight: FontWeight = 400;
  let display = false;
  const rest: string[] = [];
  for (const token of (className ?? '').split(/\s+/)) {
    if (!token) continue;
    const w = WEIGHTS[token];
    if (w) weight = w;
    else if (token === 'font-display') display = true;
    else if (token === 'font-sans' || token === 'font-mono') continue;
    else rest.push(token);
  }
  return { className: rest.join(' '), weight, display };
}

export function familyFor(weight: FontWeight = 400, display = false): string | undefined {
  if (!fontsAvailable()) return undefined;
  return (display ? fontFamily.display : fontFamily.body)[weight];
}

export const Text = forwardRef<RNText, TextProps & { className?: string }>(function Text(
  { className, style, ...rest },
  ref,
) {
  const r = useMemo(() => resolve(className), [className]);
  const family = familyFor(r.weight, r.display);
  return (
    <RNText
      ref={ref}
      className={r.className}
      style={family ? [{ fontFamily: family }, style] : style}
      {...rest}
    />
  );
});

export const TextInput = forwardRef<RNTextInput, TextInputProps & { className?: string }>(
  function TextInput({ style, placeholderTextColor, ...rest }, ref) {
    const family = familyFor(400);
    return (
      <RNTextInput
        ref={ref}
        placeholderTextColor={placeholderTextColor ?? colors.inkSoft}
        style={family ? [{ fontFamily: family }, style] : style}
        {...rest}
      />
    );
  },
);
