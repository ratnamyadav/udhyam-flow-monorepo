// What survives a refresh or a round-trip to the payment page: the
// customer's picks, their details and the booking being held for payment.
// Per tenant, in sessionStorage (this tab only, gone when it closes).

export type HeldBooking = {
  id: string;
  slotStart: string;
  slotEnd: string;
  /** ISO; null when the server didn't say. */
  expiresAt: string | null;
};

export type BookingDraft = {
  v: 1;
  savedAt: number;
  locationId: string | null;
  resourceId: string | null;
  serviceId: string | null;
  date: string | null;
  slot: { start: string; end: string; date: string } | null;
  name: string;
  email: string;
  dialCode: string;
  phone: string;
  held: HeldBooking | null;
};

// Picks older than this are stale (the times have probably moved on).
const MAX_AGE_MS = 3 * 60 * 60_000;

const key = (orgSlug: string) => `udyamflow:booking:${orgSlug}`;

export function readDraft(orgSlug: string): BookingDraft | null {
  try {
    const raw = window.sessionStorage.getItem(key(orgSlug));
    if (!raw) return null;
    const d = JSON.parse(raw) as BookingDraft;
    if (d?.v !== 1 || typeof d.savedAt !== 'number') return null;
    if (Date.now() - d.savedAt > MAX_AGE_MS) {
      window.sessionStorage.removeItem(key(orgSlug));
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

export function writeDraft(orgSlug: string, draft: Omit<BookingDraft, 'v' | 'savedAt'>): void {
  try {
    window.sessionStorage.setItem(
      key(orgSlug),
      JSON.stringify({ ...draft, v: 1, savedAt: Date.now() } satisfies BookingDraft),
    );
  } catch {
    // Private mode / storage full: the page still works, it just won't resume.
  }
}

export function clearDraft(orgSlug: string): void {
  try {
    window.sessionStorage.removeItem(key(orgSlug));
  } catch {
    // ignore
  }
}

// The confirmation page plays the "settles into the ticket" motion once,
// right after booking — not on every reload of the URL.
const settleKey = (bookingId: string) => `udyamflow:settle:${bookingId}`;

export function markJustBooked(bookingId: string): void {
  try {
    window.sessionStorage.setItem(settleKey(bookingId), '1');
  } catch {
    // ignore
  }
}

export function takeJustBooked(bookingId: string): boolean {
  try {
    const v = window.sessionStorage.getItem(settleKey(bookingId));
    if (v) window.sessionStorage.removeItem(settleKey(bookingId));
    return !!v;
  } catch {
    return false;
  }
}
