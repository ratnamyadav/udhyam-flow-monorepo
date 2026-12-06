// Locale-aware formatting shared by web and mobile. One place decides how a
// price, a time or a timezone reads, so every screen says it the same way.
//
// Times follow the viewer's locale (12-hour in en-US / en-IN, 24-hour where
// that's the norm) unless `hour12` is passed. Times are always rendered in the
// business location's timezone, never the browser's, because a booking happens
// where the business is.

const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND']);

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function memo<T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T {
  let f = cache.get(key) as T | undefined;
  if (!f) {
    f = make();
    cache.set(key, f);
  }
  return f;
}

export type FormatOptions = { locale?: string };

function defaultLocale(currency?: string): string {
  const nav = (globalThis as { navigator?: { language?: string } }).navigator;
  if (nav?.language) return nav.language;
  // React Native has no navigator.language; Intl knows the device locale.
  try {
    const l = Intl.DateTimeFormat().resolvedOptions().locale;
    if (l && l !== 'und') return l;
  } catch {}
  return currency === 'INR' ? 'en-IN' : 'en-US';
}

// Older ICU data reports India as Asia/Calcutta; treat the two as one zone.
const ZONE_ALIAS: Record<string, string> = { 'Asia/Calcutta': 'Asia/Kolkata' };
const canonicalZone = (z: string) => ZONE_ALIAS[z] ?? z;

/** ₹800, $10, ₹1,250.50 — drops ".00" on whole amounts. */
export function formatMoney(
  cents: number | null | undefined,
  currency: string,
  opts: FormatOptions & { free?: string } = {},
): string {
  if (cents == null) return '';
  if (cents === 0 && opts.free) return opts.free;
  const locale = opts.locale ?? (currency === 'INR' ? 'en-IN' : defaultLocale(currency));
  const units = ZERO_DECIMAL.has(currency) ? cents : cents / 100;
  const whole = Number.isInteger(units);
  const f = memo(
    `m|${locale}|${currency}|${whole}`,
    () =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        minimumFractionDigits: whole ? 0 : 2,
        maximumFractionDigits: whole ? 0 : 2,
      }),
  );
  return f.format(units);
}

type DateIn = Date | string | number;
const toDate = (d: DateIn) => (d instanceof Date ? d : new Date(d));

/** "10:30 am" / "10:30" in the given timezone. */
export function formatTime(
  d: DateIn,
  timeZone: string,
  opts: FormatOptions & { hour12?: boolean } = {},
): string {
  const locale = opts.locale ?? defaultLocale();
  const f = memo(
    `t|${locale}|${timeZone}|${opts.hour12}`,
    () =>
      new Intl.DateTimeFormat(locale, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
        ...(opts.hour12 === undefined ? {} : { hour12: opts.hour12 }),
      }),
  );
  return f.format(toDate(d));
}

/** "Sat 6 Dec" (or "Sat 6 Dec 2027" when not the current year). */
export function formatDate(
  d: DateIn,
  timeZone: string,
  opts: FormatOptions & { weekday?: boolean; year?: 'auto' | 'always' | 'never' } = {},
): string {
  const locale = opts.locale ?? defaultLocale();
  const date = toDate(d);
  const yearMode = opts.year ?? 'auto';
  const showYear =
    yearMode === 'always' ||
    (yearMode === 'auto' &&
      new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(date) !==
        new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(new Date()));
  const weekday = opts.weekday ?? true;
  const f = memo(
    `d|${locale}|${timeZone}|${showYear}|${weekday}`,
    () =>
      new Intl.DateTimeFormat(locale, {
        ...(weekday ? { weekday: 'short' as const } : {}),
        day: 'numeric',
        month: 'short',
        ...(showYear ? { year: 'numeric' as const } : {}),
        timeZone,
      }),
  );
  return f.format(date);
}

/** "Saturday" (or "Sat" with `short`). */
export function formatWeekday(
  d: DateIn,
  timeZone: string,
  opts: FormatOptions & { short?: boolean } = {},
): string {
  const locale = opts.locale ?? defaultLocale();
  const style = opts.short ? 'short' : 'long';
  return memo(
    `w|${locale}|${timeZone}|${style}`,
    () => new Intl.DateTimeFormat(locale, { weekday: style, timeZone }),
  ).format(toDate(d));
}

/** "December 2026" (or "Dec" with `short`, which drops the year). */
export function formatMonth(
  d: DateIn,
  timeZone: string,
  opts: FormatOptions & { short?: boolean } = {},
): string {
  const locale = opts.locale ?? defaultLocale();
  const short = !!opts.short;
  return memo(
    `mo|${locale}|${timeZone}|${short}`,
    () =>
      new Intl.DateTimeFormat(locale, {
        month: short ? 'short' : 'long',
        ...(short ? {} : { year: 'numeric' as const }),
        timeZone,
      }),
  ).format(toDate(d));
}

/** "Sat 6 Dec, 10:30 am" */
export function formatDateTime(d: DateIn, timeZone: string, opts: FormatOptions = {}): string {
  return `${formatDate(d, timeZone, opts)}, ${formatTime(d, timeZone, opts)}`;
}

/** Friendly zone name: "India time", "GMT+4", "Pacific time". */
export function formatZone(
  timeZone: string,
  at: DateIn = new Date(),
  opts: FormatOptions = {},
): string {
  if (canonicalZone(timeZone) === 'Asia/Kolkata') return 'India time';
  const locale = opts.locale ?? defaultLocale();
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone,
      timeZoneName: 'longGeneric',
    }).formatToParts(toDate(at));
    const name = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (name && !/^GMT/.test(name)) return name.replace(/ Standard Time$| Time$/, ' time');
    const short = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(toDate(at))
      .find((p) => p.type === 'timeZoneName')?.value;
    return short ?? timeZone;
  } catch {
    return timeZone;
  }
}

/** True when the viewer's own zone differs from the business's (show the zone only then). */
export function zoneDiffers(timeZone: string): boolean {
  try {
    return (
      canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone) !== canonicalZone(timeZone)
    );
  } catch {
    return true;
  }
}

/** "30 min", "1 hr", "1 hr 30 min" */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

const CYCLE_WORD: Record<string, [string, string]> = {
  day: ['day', 'days'],
  week: ['week', 'weeks'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

/** "a month" / "every 3 months" — a billing cycle in words. */
export function formatCycle(interval: string, count = 1): string {
  const [one, many] = CYCLE_WORD[interval] ?? [interval, `${interval}s`];
  return count <= 1 ? `a ${one}` : `every ${count} ${many}`;
}

/** "₹2,000 a month" / "₹5,000 every 3 months" */
export function formatCadence(
  cents: number,
  currency: string,
  interval: string,
  count = 1,
  opts: FormatOptions = {},
): string {
  return `${formatMoney(cents, currency, opts)} ${formatCycle(interval, count)}`;
}

/** Status words customers and staff see; never the raw enum. */
export const BOOKING_STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

export const BOOKING_STATUS_TONE: Record<string, StatusTone> = {
  pending_payment: 'warning',
  confirmed: 'info',
  completed: 'success',
  no_show: 'danger',
  cancelled: 'neutral',
  expired: 'neutral',
};

/** Booking payment states in words (owner and customer screens). */
export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  unpaid: 'Due',
  failed: 'Payment failed',
  covered: 'Covered by membership',
  pending: 'Payment in progress',
  paid: 'Paid',
  partially_refunded: 'Partly refunded',
  refunded: 'Refunded',
};

export const PAYMENT_STATUS_TONE: Record<string, StatusTone> = {
  unpaid: 'warning',
  failed: 'danger',
  covered: 'neutral',
  pending: 'neutral',
  paid: 'success',
  partially_refunded: 'neutral',
  refunded: 'neutral',
};
