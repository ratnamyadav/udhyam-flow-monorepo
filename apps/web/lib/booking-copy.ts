import { PROFESSIONS, type Profession, type ProfessionId } from '@udyamflow/tokens';

// Default booking-page wording per profession. Tenants can override the
// headline and intro in Settings → Branding; blank fields fall back to these.

export type BookingLayout = 'sidebar' | 'stacked' | 'inline';
export const BOOKING_LAYOUTS: BookingLayout[] = ['sidebar', 'stacked', 'inline'];

export function isBookingLayout(value: unknown): value is BookingLayout {
  return BOOKING_LAYOUTS.includes(value as BookingLayout);
}

export const HEADLINE_MAX = 120;
export const INTRO_MAX = 600;

export function professionFor(id: string | null | undefined): Profession {
  return PROFESSIONS[id as ProfessionId] ?? PROFESSIONS.doctor;
}

type Wording = {
  /** What the customer books: "an appointment", "a court". */
  thing: string;
  /** The bookable is a place ("Court 2"), not a person: "Book Court 2". */
  place: boolean;
  /** One plain sentence under the headline. */
  intro: string;
  /** Singular word for one booking in buttons and summaries. */
  noun: string;
};

const WORDING: Record<ProfessionId, Wording> = {
  doctor: {
    thing: 'an appointment',
    place: false,
    noun: 'appointment',
    intro: 'Pick a time that suits you. Your appointment is confirmed straight away.',
  },
  teacher: {
    thing: 'a lesson',
    place: false,
    noun: 'lesson',
    intro: 'Pick a time for your lesson. You’ll get a confirmation straight away.',
  },
  sports: {
    thing: 'a court',
    place: true,
    noun: 'booking',
    intro: 'Pick a court and a time. Your booking is confirmed straight away.',
  },
  salon: {
    thing: 'an appointment',
    place: false,
    noun: 'appointment',
    intro: 'Choose a service and a time. Your appointment is confirmed straight away.',
  },
  therapist: {
    thing: 'a session',
    place: false,
    noun: 'session',
    intro: 'Pick a time that works for you. Your session is confirmed straight away.',
  },
  fitness: {
    thing: 'a session',
    place: false,
    noun: 'session',
    intro: 'Pick a time to train. Your session is confirmed straight away.',
  },
};

export function wordingFor(profession: Profession): Wording {
  return WORDING[profession.id] ?? WORDING.doctor;
}

/**
 * "Book an appointment with Dr. Anika Patel", "Book Court 1", "Book a court".
 * Pass the bookable's name only when it is the one the page is about (a
 * single person or court); otherwise the generic line reads better.
 */
export function defaultHeadline(profession: Profession, resourceName?: string | null): string {
  const w = wordingFor(profession);
  const name = resourceName?.trim();
  if (!name) return `Book ${w.thing}`;
  return w.place ? `Book ${name}` : `Book ${w.thing} with ${name}`;
}

/** Second argument kept for callers that pass a title; the copy no longer uses it. */
export function defaultIntro(profession: Profession, _resourceTitle?: string | null): string {
  return wordingFor(profession).intro;
}

const HONORIFICS = new Set([
  'dr',
  'mr',
  'mrs',
  'ms',
  'miss',
  'mx',
  'prof',
  'sri',
  'shri',
  'smt',
  'kum',
  'sir',
  'dame',
]);

/** "Dr. Anika Patel" → "Anika"; "Mr Rao" → "Rao"; "" → "". */
export function firstName(fullName: string | null | undefined): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  while (parts.length > 1 && HONORIFICS.has(parts[0]!.toLowerCase().replace(/\.$/, ''))) {
    parts.shift();
  }
  return parts[0] ?? '';
}
