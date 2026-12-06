import { formatDate, formatDateTime, PROFESSIONS } from '@udyamflow/tokens';

// Staff work in India, so platform dates read in India time. Thin wrappers
// over the shared formatters that pin the zone and locale (the server has no
// navigator locale).
const ZONE = 'Asia/Kolkata';
const LOCALE = 'en-IN';

export function day(d: Date): string {
  return formatDate(d, ZONE, { locale: LOCALE, weekday: false, year: 'always' });
}

export function dayTime(d: Date): string {
  return formatDateTime(d, ZONE, { locale: LOCALE });
}

export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString(LOCALE)} ${n === 1 ? one : many}`;
}

export function professionName(id: string | null | undefined): string {
  if (!id) return 'Not set';
  return (PROFESSIONS as Record<string, { name: string } | undefined>)[id]?.name ?? 'Other';
}

const MEMBER_ROLE: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Team member',
};

export function memberRole(role: string): string {
  return MEMBER_ROLE[role] ?? 'Team member';
}
