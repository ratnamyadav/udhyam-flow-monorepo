// Curated accent palettes offered during onboarding (web + mobile) and in
// Settings → Branding. Each pairs the accent with a tint and a text shade
// that read well together.

export type AccentPreset = {
  id: string;
  label: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
};

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'teal',
    label: 'Clinic teal',
    accent: '#0f766e',
    accentSoft: '#ccfbf1',
    accentInk: '#134e4a',
  },
  {
    id: 'violet',
    label: 'Tutor violet',
    accent: '#7c3aed',
    accentSoft: '#ede9fe',
    accentInk: '#4c1d95',
  },
  {
    id: 'orange',
    label: 'Sports orange',
    accent: '#ea580c',
    accentSoft: '#ffedd5',
    accentInk: '#7c2d12',
  },
  {
    id: 'blue',
    label: 'Calm blue',
    accent: '#0284c7',
    accentSoft: '#e0f2fe',
    accentInk: '#0c4a6e',
  },
  {
    id: 'rose',
    label: 'Salon rose',
    accent: '#be185d',
    accentSoft: '#fce7f3',
    accentInk: '#831843',
  },
  {
    id: 'lime',
    label: 'Fitness lime',
    accent: '#65a30d',
    accentSoft: '#ecfccb',
    accentInk: '#3f6212',
  },
];
