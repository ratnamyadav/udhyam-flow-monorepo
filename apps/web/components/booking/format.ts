import { formatDate, formatTime } from '@udyamflow/tokens';

// Date labels for calendar days ("YYYY-MM-DD", already in the location's
// zone): formatted at noon UTC in UTC so the day never shifts. Times come
// from the slot's ISO start, formatted in the location's zone.
// The locale is always passed in from the server so SSR and hydration match.

const noonUtc = (ymd: string) => new Date(`${ymd}T12:00:00.000Z`);

/** "Sat 6 Dec" */
export function dayLabel(ymd: string, locale: string): string {
  return formatDate(noonUtc(ymd), 'UTC', { locale });
}

/** "6 Dec" */
export function dayNumberLabel(ymd: string, locale: string): string {
  return formatDate(noonUtc(ymd), 'UTC', { locale, weekday: false });
}

const weekdayFormats = new Map<string, Intl.DateTimeFormat>();
/** "Sat" — formatDate has no weekday-only form (see report: tokens `formatWeekday`). */
export function weekdayLabel(ymd: string, locale: string, style: 'short' | 'long' = 'short') {
  const k = `${locale}|${style}`;
  let f = weekdayFormats.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' });
    weekdayFormats.set(k, f);
  }
  return f.format(noonUtc(ymd));
}

const monthFormats = new Map<string, Intl.DateTimeFormat>();
/** "December 2026" for the month picker. */
export function monthLabel(ymd: string, locale: string): string {
  let f = monthFormats.get(locale);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    monthFormats.set(locale, f);
  }
  return f.format(noonUtc(ymd));
}

/** "Saturday 6 December" for screen readers. */
export function spokenDay(ymd: string, locale: string): string {
  return `${weekdayLabel(ymd, locale, 'long')} ${dayNumberLabel(ymd, locale)}`;
}

/** "10:30 am" in the location's zone. */
export function slotTime(startIso: string, timezone: string, locale: string): string {
  return formatTime(startIso, timezone, { locale });
}
