import { FONT_IDS } from '@udyamflow/tokens';
import { z } from 'zod';
import { isValidDateStr, isValidTimeZone } from './time';

export const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Colors must be 6-digit hex, e.g. #0f766e');

// Fonts are chosen from the curated list in @udyamflow/tokens (each one is
// actually loaded by the web app) and stored by id.
export const fontId = z.enum(FONT_IDS);

export const bookingLayout = z.enum(['sidebar', 'stacked', 'inline']);

export const timeZone = z.string().refine(isValidTimeZone, 'Unknown timezone');

export const currency = z.enum(['USD', 'INR']);

// Supported currencies use two decimal minor units throughout the app.
export const serviceCurrency = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.enum(['INR', 'USD', 'EUR', 'GBP']));

export const dateStr = z.string().refine(isValidDateStr, 'Expected a valid YYYY-MM-DD date');

// Wall-clock time of day, 24-hour "HH:mm".
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a time like 14:30');

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Customer dedupe key: keep digits and a leading +, drop formatting. We don't
// guess a country code — "+91 98765 43210" and "+919876543210" match, but
// a bare 10-digit number stays as typed.
export function normalizePhone(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  return trimmed.startsWith('+') ? `+${digits}` : digits;
}

export function normalizeEmail(raw: string | undefined | null): string | null {
  const e = raw?.trim().toLowerCase();
  return e ? e : null;
}

/** Escapes `%`, `_` and `\` so user text matches literally inside ILIKE. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
