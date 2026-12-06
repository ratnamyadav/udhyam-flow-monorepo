import { type Db, schema } from '@udyamflow/db';
import { eq, inArray } from 'drizzle-orm';
import { Effect } from 'effect';
import { errorForStatus, type ProviderCallError } from './effect/errors';
import { Http } from './effect/http';
import { appRuntime } from './effect/runtime';
import { env } from './env';
import { log } from './lib/log';
import { formatInTz } from './lib/time';

// Staff push notifications for the owner app (Expo push service). The
// Effect form reports a typed failure (the outbox retries it); the Promise
// form `notifyStaff` never throws: a failed push must not fail the booking
// write that triggered it.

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
  // organizationId lets the app switch to the booking's workspace before opening it.
  data: { bookingId: string; url: string; organizationId: string };
};

/** `sent`: Expo accepted the batch. `none`: nobody in the org has a device token. */
export type StaffPushOutcome = 'sent' | 'none';

export function notifyStaffEffect(
  db: Db,
  bookingId: string,
  event: StaffEvent,
): Effect.Effect<StaffPushOutcome, ProviderCallError, Http> {
  return Effect.gen(function* () {
    const messages = yield* Effect.promise(() => staffMessages(db, bookingId, event));
    if (!messages.length) return 'none' as const;
    yield* sendExpoPush(db, messages);
    return 'sent' as const;
  });
}

export async function notifyStaff(db: Db, bookingId: string, event: StaffEvent): Promise<void> {
  try {
    await appRuntime().runPromise(notifyStaffEffect(db, bookingId, event));
  } catch (err) {
    log.error('push.notify_staff_failed', { bookingId, event, err });
  }
}

async function staffMessages(db: Db, bookingId: string, event: StaffEvent): Promise<PushMessage[]> {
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
  if (!row) return [];

  const members = await db
    .select({ userId: schema.member.userId })
    .from(schema.member)
    .where(eq(schema.member.organizationId, row.booking.organizationId));
  if (!members.length) return [];
  const tokens = await db
    .select({ token: schema.pushToken.token })
    .from(schema.pushToken)
    .where(
      inArray(
        schema.pushToken.userId,
        members.map((m) => m.userId),
      ),
    );
  if (!tokens.length) return [];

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

  return tokens.map((t) => ({
    to: t.token,
    title,
    body,
    sound: 'default',
    data: { bookingId: b.id, url: `/bookings/${b.id}`, organizationId: b.organizationId },
  }));
}

// Expo accepts up to 100 messages per request. Tokens Expo reports as
// DeviceNotRegistered (app uninstalled, permission revoked) are dropped.
// Every chunk is attempted; the first failure is reported afterwards.
// Expo has no idempotency key, so a push is never retried at the HTTP level.
function sendExpoPush(
  db: Db,
  messages: PushMessage[],
): Effect.Effect<void, ProviderCallError, Http> {
  return Effect.gen(function* () {
    const http = yield* Http;
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/json',
    };
    if (env.EXPO_ACCESS_TOKEN) {
      headers.authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
    }
    let firstError: ProviderCallError | null = null;
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      const sent = yield* Effect.result(
        http.request({
          provider: 'expo',
          method: 'POST',
          url: EXPO_PUSH_URL,
          headers,
          body: JSON.stringify(chunk),
        }),
      );
      if (sent._tag === 'Failure') {
        firstError ??= sent.failure;
        continue;
      }
      const res = sent.success;
      if (!res.ok) {
        firstError ??= errorForStatus({
          provider: 'expo',
          status: res.status,
          message: `Expo push failed: HTTP ${res.status}`,
          body: res.text,
        });
        continue;
      }
      const json = res.json as {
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
        yield* Effect.promise(() =>
          db.delete(schema.pushToken).where(inArray(schema.pushToken.token, dead)),
        );
      }
    }
    if (firstError) return yield* Effect.fail(firstError);
  });
}
