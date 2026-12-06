'use client';

import { ACCENT_PRESETS, type FontId, fontIdFrom, isHexColor } from '@udyamflow/tokens';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { accentBlockReason } from '@/components/theme/brand-controls';
import { browserTimezone, defaultCurrencyFor } from '@/lib/timezones';

export const STEPS = ['account', 'template', 'brand', 'locations', 'ready'] as const;
export type StepKey = (typeof STEPS)[number];
export const STEP_LABELS: Record<StepKey, string> = {
  account: 'Business',
  template: 'Template',
  brand: 'Brand',
  locations: 'Locations',
  ready: 'Ready',
};

export type LocationDraft = {
  name: string;
  address: string;
  timezone: string;
  currency: 'USD' | 'INR';
};

// Cross-step onboarding state. Persisted to sessionStorage so a refresh in the
// middle of the wizard doesn't blow away the user's input.
export type OnboardingState = {
  business: string;
  slug: string;
  /** True once the owner types in the booking-link field; until then it follows the name. */
  slugEdited: boolean;
  email: string;
  templateId: 'doctor' | 'teacher' | 'sports' | 'salon' | 'therapist' | 'fitness';
  logoText: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  radius: number;
  /** Heading font id from FONT_OPTIONS (not a CSS stack). */
  fontDisplay: FontId;
  locations: Array<{
    id: string;
    name: string;
    address?: string;
    timezone: string;
    currency: 'USD' | 'INR';
  }>;
  /** The location being typed on step 4, kept across refreshes. */
  locationDraft: LocationDraft;
  /** Steps the owner has confirmed with Continue. */
  done: StepKey[];
  organizationId?: string;
  /** Server message for the booking link (e.g. already taken), shown on step 1. */
  slugError?: string;
};

function emptyDraft(): LocationDraft {
  const timezone = browserTimezone();
  return { name: '', address: '', timezone, currency: defaultCurrencyFor(timezone) };
}

const FIRST_PRESET = ACCENT_PRESETS[0]!;

const DEFAULTS: OnboardingState = {
  business: '',
  slug: '',
  slugEdited: false,
  email: '',
  templateId: 'doctor',
  logoText: '',
  accent: FIRST_PRESET.accent,
  accentSoft: FIRST_PRESET.accentSoft,
  accentInk: FIRST_PRESET.accentInk,
  radius: 8,
  fontDisplay: 'inter',
  locations: [],
  locationDraft: { name: '', address: '', timezone: 'UTC', currency: 'USD' },
  done: [],
};

const STORAGE_KEY = 'udyamflow-onboarding-v1';

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Whether a step's own requirements are met (not whether later ones are). */
export function stepComplete(s: OnboardingState, key: StepKey): boolean {
  switch (key) {
    case 'account':
      return s.business.trim().length >= 2 && s.slug.length >= 2 && SLUG_RE.test(s.slug);
    case 'template':
      return s.done.includes('template');
    case 'brand':
      return (
        s.done.includes('brand') &&
        [s.accent, s.accentSoft, s.accentInk].every(isHexColor) &&
        !accentBlockReason(s.accent)
      );
    case 'locations':
    case 'ready':
      return !!s.organizationId;
  }
}

/** Index of the furthest step the owner may open: the first incomplete one. */
export function furthestStep(s: OnboardingState): number {
  if (s.organizationId) return STEPS.length - 1;
  const i = STEPS.findIndex((k) => !stepComplete(s, k));
  return i === -1 ? STEPS.length - 1 : i;
}

type Ctx = {
  state: OnboardingState;
  /** False until sessionStorage has been read — avoid redirecting on defaults. */
  hydrated: boolean;
  patch: (p: Partial<OnboardingState>) => void;
  markDone: (step: StepKey, p?: Partial<OnboardingState>) => void;
  reset: () => void;
  /** Forget the saved draft without touching what's on screen (leaving the wizard). */
  discard: () => void;
};

const OnboardingCtx = createContext<Ctx | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OnboardingState>(DEFAULTS);
  const [hydrated, setHydrated] = useState(false);
  const discarded = useRef(false);

  useEffect(() => {
    let next: OnboardingState = { ...DEFAULTS, locationDraft: emptyDraft() };
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<OnboardingState>;
        // Older drafts stored locations without timezone / currency.
        const locations = (saved.locations ?? []).map((l) => ({
          ...l,
          timezone: l.timezone || browserTimezone(),
          currency: l.currency === 'USD' ? ('USD' as const) : ('INR' as const),
        }));
        next = {
          ...next,
          ...saved,
          // Older drafts had no flag: a link that isn't the name's slug was edited.
          slugEdited:
            saved.slugEdited ?? !!(saved.slug && saved.slug !== slugify(saved.business ?? '')),
          // Drafts from before font ids stored a CSS stack.
          fontDisplay: fontIdFrom(saved.fontDisplay),
          locations,
          locationDraft: { ...next.locationDraft, ...saved.locationDraft },
          done: Array.isArray(saved.done) ? saved.done : [],
        };
      }
    } catch {
      // ignore — sessionStorage unavailable or malformed
    }
    setState(next);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || discarded.current) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [hydrated, state]);

  const patch = useCallback((p: Partial<OnboardingState>) => setState((s) => ({ ...s, ...p })), []);

  const markDone = useCallback(
    (step: StepKey, p: Partial<OnboardingState> = {}) =>
      setState((s) => ({
        ...s,
        ...p,
        done: s.done.includes(step) ? s.done : [...s.done, step],
      })),
    [],
  );

  const reset = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setState({ ...DEFAULTS, locationDraft: emptyDraft() });
  }, []);

  const discard = useCallback(() => {
    discarded.current = true;
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return (
    <OnboardingCtx.Provider value={{ state, hydrated, patch, markDone, reset, discard }}>
      {children}
    </OnboardingCtx.Provider>
  );
}

export function useOnboarding() {
  const ctx = useContext(OnboardingCtx);
  if (!ctx) throw new Error('useOnboarding must be used inside OnboardingProvider');
  return ctx;
}

/** "Patel Family Clinic" → "patel-family-clinic" (the booking-link rule). */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}
