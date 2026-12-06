import { designColors, radii, touchTarget } from '@udyamflow/tokens';

// Raw colour values for the few props that can't take a className
// (icon `color`, ActivityIndicator, RefreshControl, tab bar tints, native
// header/background colours). Everything else uses the token utilities
// (`bg-surface`, `text-ink`, …) generated into tokens.css from the same source.
// The app ships light only (app.json userInterfaceStyle).
export const colors = designColors.light;

export { radii, touchTarget };

// Font family names registered by lib/fonts.ts. On Android a custom font's
// weights are separate families, so weight picks the family (components/text.tsx).
export const fontFamily = {
  body: {
    400: 'Mukta_400Regular',
    500: 'Mukta_500Medium',
    600: 'Mukta_600SemiBold',
    700: 'Mukta_700Bold',
  },
  display: {
    400: 'AnekLatin_500Medium',
    500: 'AnekLatin_500Medium',
    600: 'AnekLatin_600SemiBold',
    700: 'AnekLatin_700Bold',
  },
} as const;

export type FontWeight = keyof (typeof fontFamily)['body'];
