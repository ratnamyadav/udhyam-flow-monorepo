import {
  ACCENT_PRESETS,
  deriveAccentPalette,
  isHexColor,
  type ProfessionId,
} from '@udyamflow/tokens';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

// In-app workspace setup (phone + tablet): the same workspace the web
// onboarding creates, in one `onboarding.createOrganization` call, followed by
// the first team member and service so the booking page is bookable as soon
// as setup ends. State lives in the app/setup stack's layout and is gone once
// the user leaves it.

export type SetupLocation = {
  key: string;
  name: string;
  address: string;
  timezone: string;
  currency: Currency;
};

export type SetupState = {
  business: string;
  slug: string;
  /** False until the user edits the link themselves; until then it follows the name. */
  slugEdited: boolean;
  templateId: ProfessionId;
  logoText: string;
  logoEdited: boolean;
  accent: string;
  accentSoft: string;
  accentInk: string;
  locations: SetupLocation[];
  /** Set once the workspace exists — later steps must never create a second one. */
  organizationId?: string;
  /** Set once the first team member exists, so a retry doesn't add a duplicate. */
  resourceId?: string;
  resourceName?: string;
  /** Server message for the booking link (e.g. already taken), shown on step 1. */
  slugError?: string;
};

const DEFAULTS: SetupState = {
  business: '',
  slug: '',
  slugEdited: false,
  templateId: 'doctor',
  logoText: '',
  logoEdited: false,
  // First preset (clinic teal) until the owner picks a colour.
  accent: ACCENT_PRESETS[0]?.accent ?? '',
  accentSoft: ACCENT_PRESETS[0]?.accentSoft ?? '',
  accentInk: ACCENT_PRESETS[0]?.accentInk ?? '',
  locations: [],
};

type Ctx = {
  state: SetupState;
  patch: (p: Partial<SetupState>) => void;
  reset: () => void;
};

const SetupCtx = createContext<Ctx | null>(null);

export function SetupProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SetupState>(DEFAULTS);
  const patch = useCallback((p: Partial<SetupState>) => setState((s) => ({ ...s, ...p })), []);
  const reset = useCallback(() => setState(DEFAULTS), []);
  const value = useMemo(() => ({ state, patch, reset }), [state, patch, reset]);
  return <SetupCtx.Provider value={value}>{children}</SetupCtx.Provider>;
}

export function useSetup(): Ctx {
  const ctx = useContext(SetupCtx);
  if (!ctx) throw new Error('useSetup must be used inside the setup stack');
  return ctx;
}

// ─── Business name / booking link ──────────────────────────────────────────

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/** Mirrors the server rule: lowercase words joined by single dashes. */
export function isValidSlug(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 60 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/** "Patel Family Clinic" → "PF"; "Kavya" → "KA". */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

// ─── Colors ────────────────────────────────────────────────────────────────

/** Accepts "0f766e" or "#0F766E"; returns "#0f766e", or null while incomplete. */
export function parseHex(raw: string): string | null {
  const v = raw.trim().replace(/^#?/, '#').toLowerCase();
  return isHexColor(v) && v.length === 7 ? v : null;
}

export function paletteFor(accent: string) {
  return { accent, ...deriveAccentPalette(accent) };
}

// ─── Locations ─────────────────────────────────────────────────────────────

export const CURRENCIES = ['INR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

// Same short list as the web location forms (apps/web/lib/timezones.ts); the
// device's own zone is always offered first.
const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Africa/Johannesburg',
  'UTC',
];

export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

export function timezoneOptions(): string[] {
  return [...new Set([deviceTimezone(), ...COMMON_TIMEZONES])];
}

export function defaultCurrencyFor(timezone: string): Currency {
  return timezone === 'Asia/Kolkata' || timezone === 'Asia/Calcutta' ? 'INR' : 'USD';
}

/** "Asia/Kolkata" → "Kolkata"; "America/New_York" → "New York". */
export function timezoneCity(timezone: string): string {
  return (timezone.split('/').pop() ?? timezone).replace(/_/g, ' ');
}

// ─── Progress ──────────────────────────────────────────────────────────────

export const SETUP_STEPS = ['Business', 'Bookings', 'Look', 'Location', 'Team'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
