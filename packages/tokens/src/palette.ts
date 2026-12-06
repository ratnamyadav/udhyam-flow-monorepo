// Neutral app palette, derived from the design tokens (src/design.ts).
import { designColors as colors } from './design';

const pick = (m: (typeof colors)['light'] | (typeof colors)['dark']) => ({
  bg: m.bg,
  surface: m.surface,
  surfaceMute: m.surfaceMute,
  border: m.border,
  borderStrong: m.borderStrong,
  ink: m.ink,
  inkMute: m.inkMute,
  inkSoft: m.inkSoft,
  danger: m.danger,
  success: m.success,
  highlight: m.highlight,
});

export const palette = { light: pick(colors.light), dark: pick(colors.dark) } as const;

export type PaletteMode = keyof typeof palette;
export type PaletteTokens = (typeof palette)[PaletteMode];

// UdyamFlow's own brand: indigo ink, marigold mark.
export const UDYAM_BRAND = {
  accent: colors.light.ink,
  accentBg: colors.light.surface,
  highlight: colors.light.brand,
} as const;
