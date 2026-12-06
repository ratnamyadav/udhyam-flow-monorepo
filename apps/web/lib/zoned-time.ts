// Small wall-clock helpers for the owner app. Display formatting lives in
// @udyamflow/tokens (formatTime / formatDate / formatZone); these only do
// arithmetic in a location's timezone.

export { addDaysYmd, ymdInZone } from './timezones';

/** Minutes since local midnight of `d` in `timeZone`. */
export function minutesInZone(d: Date | string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(typeof d === 'string' ? new Date(d) : d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

/** A YYYY-MM-DD date as a Date at local noon in `timeZone` (safe for formatDate). */
export function noonOf(ymd: string): Date {
  return new Date(`${ymd}T12:00:00.000Z`);
}

/** "HH:MM" ⇄ minutes. */
export function toHHMM(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function fromHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 24 || mm > 59 || (h === 24 && mm > 0)) return null;
  return h * 60 + mm;
}
