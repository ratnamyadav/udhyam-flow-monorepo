import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './env';

// Customer "manage this booking" links (change the time or cancel), sent
// only to the customer in their confirmation. Ported from feat/agent-mcp.
//
// The token is an HMAC over the booking id and an expiry (24 h after the
// appointment), so status pages, checkout URLs and the short reference code
// never authorize changes. The "booking-management:v1" prefix keeps it from
// being valid for anything else signed with the same secret.

const PURPOSE = 'booking-management:v1';
const VALID_AFTER_START_MS = 24 * 60 * 60_000;

function secret(): string | null {
  const value = env.BETTER_AUTH_SECRET;
  return value && value.length >= 32 ? value : null;
}

export function bookingManagementToken(bookingId: string, slotStart: Date): string | null {
  const key = secret();
  if (!key) return null;
  const expires = Math.floor((slotStart.getTime() + VALID_AFTER_START_MS) / 1000);
  const signature = createHmac('sha256', key)
    .update(`${PURPOSE}:${bookingId}:${expires}`)
    .digest('base64url');
  return `${expires}.${signature}`;
}

export function verifyBookingManagementToken(
  bookingId: string,
  token: string,
  now = Date.now(),
): boolean {
  const key = secret();
  if (!key) return false;
  const match = /^(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match || Number(match[1]) * 1000 <= now) return false;
  const expected = createHmac('sha256', key).update(`${PURPOSE}:${bookingId}:${match[1]}`).digest();
  const actual = Buffer.from(match[2]!, 'base64url');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function bookingManagementUrl(bookingId: string, slotStart: Date): string | null {
  const token = bookingManagementToken(bookingId, slotStart);
  if (!token) return null;
  const base = (env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/manage-booking?booking=${encodeURIComponent(bookingId)}&token=${encodeURIComponent(token)}`;
}
