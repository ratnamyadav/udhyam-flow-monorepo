import { type Db, schema } from '@udyamflow/db';
import { eq, inArray } from 'drizzle-orm';
import { env } from './env';
import { formatInTz } from './lib/time';

// Staff push notifications for the owner app (Expo push service). Like the
// customer notices in notify.ts, these never throw: a failed push must not
// fail the booking write that triggered it.

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TOKEN_PATTERN = /^Expo(nent)?PushToken\[[^\]]+\]$/;

export function isExpoPushToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export type StaffEvent =
  | 'booked' // new confirmed booking (free / pay-at-venue, or payment just landed)
  | 'customer_cancelled' // customer tapped Cancel on the WhatsApp reminder
  | 'reschedule_requested' // customer asked for another time on WhatsApp
  | 'customer_rescheduled'; // customer moved it themselves (manage-booking link)

type PushMessage = {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: { bookingId: string; url: string };
};

export async function notifyStaff(db: Db, bookingId: string, event: StaffEvent): Promise<void> {
  try {
    const [row] = await db
      .select({
        booking: schema.booking,
        resourceName: schema.resource.name,
        timezone: schema.location.timezone,
      })
      .from(schema.booking)
      .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
      .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
      .where(eq(schema.booking.id, bookingId));
    if (!row) return;

    const members = await db
      .select({ userId: schema.member.userId })
      .from(schema.member)
      .where(eq(schema.member.organizationId, row.booking.organizationId));
    if (!members.length) return;
    const tokens = await db
      .select({ token: schema.pushToken.token })
      .from(schema.pushToken)
      .where(
        inArray(
          schema.pushToken.userId,
          members.map((m) => m.userId),
        ),
      );
    if (!tokens.length) return;

    const b = row.booking;
    const when = formatInTz(b.slotStart, row.timezone, 'EEE d MMM, HH:mm');
    const service = b.serviceSnapshot?.name;
    const what = [service, row.resourceName].filter(Boolean).join(' · ');
    const { title, body } =
      event === 'booked'
        ? { title: `New booking · ${b.customerName}`, body: `${when} — ${what}` }
        : event === 'customer_cancelled'
          ? { title: `Cancelled · ${b.customerName}`, body: `${when} — ${what} is free again.` }
          : event === 'customer_rescheduled'
            ? { title: `Moved · ${b.customerName}`, body: `Now ${when} — ${what}.` }
            : {
                title: `Reschedule request · ${b.customerName}`,
                body: `Wants to move ${when} (${what}). Open to pick a new time.`,
              };

    const messages: PushMessage[] = tokens.map((t) => ({
      to: t.token,
      title,
      body,
      sound: 'default',
      data: { bookingId: b.id, url: `/bookings/${b.id}` },
    }));
    await sendExpoPush(db, messages);
  } catch (err) {
    console.error('notifyStaff failed', err);
  }
}

// Expo accepts up to 100 messages per request. Tokens Expo reports as
// DeviceNotRegistered (app uninstalled, permission revoked) are dropped.
async function sendExpoPush(db: Db, messages: PushMessage[]): Promise<void> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
  };
  if (env.EXPO_ACCESS_TOKEN) {
    headers.authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
  }
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      console.error(`Expo push failed: HTTP ${res.status}`);
      continue;
    }
    const json = (await res.json().catch(() => null)) as {
      data?: { status: string; details?: { error?: string } }[];
    } | null;
    const dead = (json?.data ?? [])
      .map((ticket, j) =>
        ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered'
          ? chunk[j]?.to
          : undefined,
      )
      .filter((t): t is string => !!t);
    if (dead.length) {
      await db.delete(schema.pushToken).where(inArray(schema.pushToken.token, dead));
    }
  }
}
