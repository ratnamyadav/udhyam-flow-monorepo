import {
  BOOKING_STATUS_LABEL,
  formatDate as fmtDate,
  formatDateTime as fmtDateTime,
  formatMoney as fmtMoney,
  formatTime as fmtTime,
  formatZone as fmtZone,
  zoneDiffers,
} from '@udyamflow/tokens';

// Thin wrappers over the shared formatters in @udyamflow/tokens, passing the
// device's locale (React Native has no navigator.language, so the shared
// default would always be en-US). Booking times are always rendered in the
// booking location's timezone, never the device's. Calendar-date maths
// ("YYYY-MM-DD") lives here too.

type DateInput = Date | string | number;

const deviceLocale = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-IN';
  } catch {
    return 'en-IN';
  }
})();

const opts = { locale: deviceLocale };

/** "10:30 am" (or "10:30" where the locale uses 24-hour) in the given timezone. */
export function formatTime(value: DateInput, timeZone: string | undefined) {
  return fmtTime(value, timeZone ?? 'UTC', opts);
}

/** "10:30 am – 11:00 am" */
export function formatTimeRange(start: DateInput, end: DateInput, timeZone: string | undefined) {
  return `${formatTime(start, timeZone)} – ${formatTime(end, timeZone)}`;
}

/** "Sat 6 Dec" in the given timezone. */
export function formatDay(value: DateInput, timeZone: string | undefined) {
  return fmtDate(value, timeZone ?? 'UTC', opts);
}

/** "Sat 6 Dec, 10:30 am" in the given timezone. */
export function formatDateTime(value: DateInput, timeZone: string | undefined) {
  return fmtDateTime(value, timeZone ?? 'UTC', opts);
}

/** "India time", "Pacific time". */
export function formatZone(timeZone: string | undefined) {
  return timeZone ? fmtZone(timeZone, new Date(), opts) : '';
}

/** The zone name only when the device is somewhere else (otherwise ''). */
export function zoneNote(timeZone: string | undefined) {
  return timeZone && zoneDiffers(timeZone) ? formatZone(timeZone) : '';
}

/** ₹800, $10. Empty string for a missing amount. */
export function formatMoney(amountCents: number | null | undefined, currency: string | null) {
  if (amountCents == null) return '';
  if (!currency) return String(amountCents / 100);
  try {
    return fmtMoney(amountCents, currency);
  } catch {
    return `${currency} ${(amountCents / 100).toFixed(2)}`;
  }
}

// ─── Calendar dates ("YYYY-MM-DD") ──────────────────────────────────────────

/** Today's calendar date in the given timezone. */
export function todayInTimeZone(timeZone?: string): string {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value;
    const y = get('year');
    const m = get('month');
    const d = get('day');
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fall through
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function ymdToUtcNoon(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12));
}

/** Adds whole days to a calendar date. */
export function addDays(ymd: string, days: number): string {
  const date = ymdToUtcNoon(ymd);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const partsFmt = new Map<string, Intl.DateTimeFormat>();
function part(date: Date, key: 'weekday' | 'month' | 'monthLong') {
  let f = partsFmt.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(deviceLocale, {
      timeZone: 'UTC',
      ...(key === 'weekday'
        ? { weekday: 'short' }
        : key === 'month'
          ? { month: 'short' }
          : { month: 'long', year: 'numeric' }),
    });
    partsFmt.set(key, f);
  }
  return f.format(date);
}

/** { weekday: 'Sat', day: '6', month: 'Dec', monthYear: 'December 2026' } */
export function calendarDateParts(ymd: string) {
  const date = ymdToUtcNoon(ymd);
  return {
    weekday: part(date, 'weekday'),
    day: String(date.getUTCDate()),
    month: part(date, 'month'),
    monthYear: part(date, 'monthLong'),
  };
}

/** "Sat 6 Dec" for a calendar date, without a timezone round-trip. */
export function calendarDateLabel(ymd: string) {
  const p = calendarDateParts(ymd);
  return `${p.weekday} ${p.day} ${p.month}`;
}

// ─── Status words ───────────────────────────────────────────────────────────

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  unpaid: 'Unpaid',
  covered: 'Membership',
  pending: 'Payment pending',
  paid: 'Paid',
  partially_refunded: 'Partly refunded',
  refunded: 'Refunded',
  failed: 'Payment failed',
};

/** Words for a booking status; never the raw enum. */
export function bookingStatusLabel(status: string) {
  return BOOKING_STATUS_LABEL[status] ?? 'Booking';
}

/** Words for a payment status; never the raw enum. */
export function paymentStatusLabel(status: string) {
  return PAYMENT_STATUS_LABEL[status] ?? 'Payment';
}
