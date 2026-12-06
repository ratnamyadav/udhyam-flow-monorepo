// UdyamFlow design tokens — the single source for colour, type, radius and
// motion. `scripts/build-css.ts` turns this file into the CSS that the web
// apps (packages/ui/src/tokens.css) and the Expo app (apps/mobile/tokens.css)
// import, so the two can't drift. Edit here, then run
// `pnpm --filter @udyamflow/tokens build:css`.
//
// This file must stay import-free: the build script runs it with Node's
// built-in TypeScript support, which doesn't resolve extensionless imports.
//
// Identity: an appointment book. Indigo ink on white paper with a cool mist
// page, marigold as UdyamFlow's own mark. On a tenant's booking page the
// tenant's accent is the only strong colour, so the chrome stays neutral.

export const designColors = {
  light: {
    bg: '#F1F2F7', // mist — page background, the unbooked time grid
    surface: '#FFFFFF', // paper
    surfaceMute: '#F6F7FB',
    border: '#DCDFEA', // decorative rules and card edges
    borderStrong: '#7E849E', // control boundaries (≥3:1 on surface and bg)
    ink: '#1B1F4B', // indigo
    inkMute: '#474C70',
    inkSoft: '#5E6386', // ≥5:1 on bg, surface, surface-mute
    danger: '#C0352E', // brick
    dangerSoft: '#FBE9E7',
    success: '#1D7548', // leaf
    successSoft: '#E4F3EA',
    warning: '#8F5300',
    warningSoft: '#FFF1D6',
    highlight: '#8F5300', // marigold-derived text tone, ≥5.5:1
    brand: '#F5A300', // marigold — always a fill under ink text, never text on white
    brandSoft: '#FFF1D6',
    onBrand: '#1B1F4B',
    focus: '#1B1F4B',
    // Status icons on an ink surface (toasts): the opposite mode's tones.
    onInkSuccess: '#5CC28C',
    onInkDanger: '#F27D75',
  },
  dark: {
    bg: '#0F1230',
    surface: '#161A3C',
    surfaceMute: '#1E2348',
    border: '#2A2F5E',
    borderStrong: '#6A70A0',
    ink: '#ECEEF8',
    inkMute: '#B3B7D5',
    inkSoft: '#9095BC',
    danger: '#F27D75',
    dangerSoft: '#3A1D2A',
    success: '#5CC28C',
    successSoft: '#163A34',
    warning: '#FFC14D',
    warningSoft: '#3A2F1C',
    highlight: '#FFC14D',
    brand: '#F5A300',
    brandSoft: '#3A2F1C',
    onBrand: '#1B1F4B',
    focus: '#FFC14D',
    onInkSuccess: '#1D7548',
    onInkDanger: '#C0352E',
  },
} as const;

export type ColorMode = keyof typeof designColors;
export type ColorToken = keyof (typeof designColors)['light'];

// Eight-step scale, 12px floor. [size px, line-height]. Tailwind's text-xs …
// text-4xl are remapped onto these, so `text-sm` means 14px everywhere.
export const typeScale = {
  xs: [12, 1.5],
  sm: [14, 1.5],
  base: [16, 1.55],
  lg: [18, 1.45],
  xl: [22, 1.3],
  '2xl': [28, 1.2],
  '3xl': [40, 1.08],
  '4xl': [64, 1],
} as const;

export const designFonts = {
  // Anek Latin (variable weight + width): display, times, prices.
  display: 'Anek Latin',
  // Mukta: body and UI text. Both have Devanagari siblings for a Hindi UI.
  body: 'Mukta',
} as const;

export const radii = {
  control: 8, // inputs, buttons, chips, slots
  container: 14, // cards, dialogs, drawers
  pill: 999,
} as const;

export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
  // Settling ease for things arriving (dialogs, the confirmation ticket).
  easeOut: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  easeInOut: 'cubic-bezier(0.6, 0, 0.3, 1)',
} as const;

export const touchTarget = 44;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** `--color-*` custom properties for one mode. */
export function colorVars(mode: ColorMode): Record<string, string> {
  return Object.fromEntries(
    Object.entries(designColors[mode]).map(([k, v]) => [`--color-${kebab(k)}`, v.toLowerCase()]),
  );
}
