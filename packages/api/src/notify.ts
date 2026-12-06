import { type Db, schema } from '@udyamflow/db';
import { isMsg91Configured } from '@udyamflow/notifications';
import { type Delivery, Notifier } from '@udyamflow/notifications/effect';
import { eq } from 'drizzle-orm';
import { Effect, Result } from 'effect';
import { bookingManagementUrl } from './booking-management';
import { type ProviderCallError, ProviderUnavailable } from './effect/errors';
import { appRuntime } from './effect/runtime';
import { env } from './env';
import { log } from './lib/log';
import { formatInTz } from './lib/time';
import { escapeHtml } from './lib/validate';

// Customer-facing booking notifications. Channels (email, SMS, WhatsApp) go
// out concurrently; each has its own timeout, and email — the only channel
// with an idempotency key — is retried by the HTTP layer. The result is a
// typed outcome per channel: the notification outbox records it and retries
// only the channels that failed with a retryable error.
//
// The Promise wrappers (`notifyConfirmed`, `notifyCancelled`) never throw: a
// failed SMS must never roll back or fail a booking write. They log failed
// channels instead.

export type Channel = 'email' | 'sms' | 'whatsapp';

export type ChannelOutcome =
  | { status: 'sent' | 'logged' }
  | { status: 'rejected' | 'unavailable' | 'conflict'; error: ProviderCallError };

export type NoticeResult = {
  /** False when the booking no longer exists. */
  found: boolean;
  channels: Partial<Record<Channel, ChannelOutcome>>;
};

const CHANNEL_TIMEOUT = '15 seconds';

export function referenceCodeFor(bookingId: string): string {
  return bookingId.slice(-6).toUpperCase();
}

async function loadBookingForNotice(db: Db, bookingId: string) {
  const [row] = await db
    .select({
      booking: schema.booking,
      resourceName: schema.resource.name,
      timezone: schema.location.timezone,
      locationName: schema.location.name,
      orgName: schema.organization.name,
      enableSms: schema.tenantSettings.enableSms,
      enableWhatsapp: schema.tenantSettings.enableWhatsapp,
    })
    .from(schema.booking)
    .innerJoin(schema.resource, eq(schema.resource.id, schema.booking.resourceId))
    .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
    .innerJoin(schema.organization, eq(schema.organization.id, schema.booking.organizationId))
    .leftJoin(
      schema.tenantSettings,
      eq(schema.tenantSettings.organizationId, schema.booking.organizationId),
    )
    .where(eq(schema.booking.id, bookingId));
  return row ?? null;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function emailShell(title: string, body: string): string {
  return `
    <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:auto;padding:24px;">
      <h2 style="margin:0 0 12px 0;font-weight:500;color:#1a1815;">${title}</h2>
      ${body}
    </div>
  `.trim();
}

type ChannelSends = Partial<Record<Channel, Effect.Effect<Delivery, ProviderCallError, Notifier>>>;

// Runs the channels concurrently, each bounded by a timeout, and collects a
// typed outcome per channel (never fails).
function sendChannels(sends: ChannelSends) {
  const bounded = Object.fromEntries(
    Object.entries(sends).map(([channel, send]) => [
      channel,
      send!.pipe(
        Effect.timeoutOrElse({
          duration: CHANNEL_TIMEOUT,
          orElse: () =>
            Effect.fail(
              new ProviderUnavailable({
                provider: channel,
                message: `${channel} notification timed out after ${CHANNEL_TIMEOUT}`,
              }),
            ),
        }),
      ),
    ]),
  ) as Record<string, Effect.Effect<Delivery, ProviderCallError, Notifier>>;
  return Effect.all(bounded, { concurrency: 'unbounded', mode: 'result' }).pipe(
    Effect.map((results) => {
      const channels: Partial<Record<Channel, ChannelOutcome>> = {};
      for (const [channel, result] of Object.entries(results)) {
        channels[channel as Channel] = Result.isSuccess(result)
          ? { status: result.success }
          : {
              status:
                result.failure._tag === 'ProviderRejected'
                  ? 'rejected'
                  : result.failure._tag === 'ProviderConflict'
                    ? 'conflict'
                    : 'unavailable',
              error: result.failure,
            };
      }
      return channels;
    }),
  );
}

export type ConfirmedOptions = {
  rescheduled?: boolean;
  /** Channels already delivered by an earlier attempt (outbox retries). */
  skip?: ReadonlySet<Channel>;
  /** Prefix for provider idempotency keys (e.g. the outbox row id). */
  idempotencyKey?: string;
};

// `rescheduled`: staff moved the booking. SMS / WhatsApp reuse the
// confirmation templates (they state the new time); the email says so.
export function notifyConfirmedEffect(
  db: Db,
  bookingId: string,
  opts: ConfirmedOptions = {},
): Effect.Effect<NoticeResult, never, Notifier> {
  return Effect.gen(function* () {
    const row = yield* Effect.promise(() => loadBookingForNotice(db, bookingId));
    if (!row) return { found: false, channels: {} };
    const notifier = yield* Notifier;
    const b = row.booking;
    const when = formatInTz(b.slotStart, row.timezone, 'd MMM yyyy, HH:mm');
    const ref = referenceCodeFor(b.id);
    const name = firstName(b.customerName);
    // Online sessions: the join link is the one thing the customer needs on
    // the day, so it goes into every channel.
    const link = b.meetingUrl;
    // Lets the customer change the time or cancel; email only, because the
    // SMS / WhatsApp texts are fixed, pre-approved templates.
    const manageUrl = bookingManagementUrl(b.id, b.slotStart);
    // One key per booking time: a retry (or a second delivery of the same
    // reschedule) never emails twice.
    const emailKey = `${opts.idempotencyKey ?? `${opts.rescheduled ? 'rescheduled' : 'confirmed'}:${b.id}`}:${b.slotStart.getTime()}:email`;
    const skip = opts.skip ?? new Set<Channel>();
    const sends: ChannelSends = {};

    if (b.customerEmail && !skip.has('email')) {
      sends.email = notifier.email({
        to: b.customerEmail,
        idempotencyKey: emailKey,
        subject: opts.rescheduled
          ? `New time: ${when} — ${row.orgName}`
          : link
            ? `Your online session on ${when} — ${row.orgName}`
            : `Booking confirmed — ${row.orgName}`,
        html: emailShell(
          opts.rescheduled ? 'Your booking has a new time' : 'Your booking is confirmed',
          `<p style="color:#5e5b54;line-height:1.6;">
            Hi ${escapeHtml(name)}, your appointment with <strong>${escapeHtml(row.resourceName)}</strong>
            at ${escapeHtml(row.orgName)} (${escapeHtml(row.locationName)}) is confirmed for
            <strong>${escapeHtml(when)}</strong> (${escapeHtml(row.timezone)}).
          </p>
          ${
            link
              ? `<p style="color:#5e5b54;line-height:1.6;">Join here: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`
              : ''
          }
          ${
            manageUrl
              ? `<p style="color:#5e5b54;line-height:1.6;">Need another time? <a href="${escapeHtml(manageUrl)}">Manage this booking</a> to change the time or cancel before it starts.</p>`
              : ''
          }
          <p style="color:#9a978f;font-size:12px;">Reference: ${ref}</p>`,
        ),
      });
    }
    if (b.customerPhone && row.enableSms && !skip.has('sms')) {
      sends.sms = notifier.sms({
        to: b.customerPhone,
        body: `Hi ${name}, your appointment with ${row.resourceName} on ${when} is confirmed. Ref: ${ref}${link ? ` Join: ${link}` : ''}`,
        variables: { name, resource: row.resourceName, when, ref, ...(link ? { link } : {}) },
      });
    }
    if (b.customerPhone && row.enableWhatsapp && !skip.has('whatsapp')) {
      // Online bookings use `booking_confirmed_online`: same four body
      // params as `booking_confirmed` plus {{5}} = join link.
      sends.whatsapp = notifier.whatsApp({
        to: b.customerPhone,
        template: link ? 'booking_confirmed_online' : 'booking_confirmed',
        params: [name, row.resourceName, when, ref, ...(link ? [link] : [])],
      });
    }
    return { found: true, channels: yield* sendChannels(sends) };
  });
}

export function notifyCancelledEffect(
  db: Db,
  bookingId: string,
): Effect.Effect<NoticeResult, never, Notifier> {
  return Effect.gen(function* () {
    const row = yield* Effect.promise(() => loadBookingForNotice(db, bookingId));
    if (!row) return { found: false, channels: {} };
    const notifier = yield* Notifier;
    const b = row.booking;
    const when = formatInTz(b.slotStart, row.timezone, 'd MMM yyyy, HH:mm');
    const ref = referenceCodeFor(b.id);
    const name = firstName(b.customerName);
    const sends: ChannelSends = {};

    if (b.customerEmail) {
      sends.email = notifier.email({
        to: b.customerEmail,
        idempotencyKey: `cancelled:${b.id}:email`,
        subject: `Booking cancelled — ${row.orgName}`,
        html: emailShell(
          'Your booking was cancelled',
          `<p style="color:#5e5b54;line-height:1.6;">
            Hi ${escapeHtml(name)}, your appointment with ${escapeHtml(row.resourceName)} on
            <strong>${escapeHtml(when)}</strong> has been cancelled. Please rebook if needed.
          </p>
          <p style="color:#9a978f;font-size:12px;">Reference: ${ref}</p>`,
        ),
      });
    }

    if (b.customerPhone && row.enableSms) {
      // MSG91 sends the DLT template, not `body`. Without a dedicated
      // cancellation template we'd send the "confirmed" text — skip instead.
      const templateId = env.MSG91_SMS_CANCEL_TEMPLATE_ID;
      if (isMsg91Configured() && !templateId) {
        log.warn('notify.cancel_sms_skipped', {
          bookingId: b.id,
          reason: 'MSG91_SMS_CANCEL_TEMPLATE_ID is not set',
        });
      } else {
        sends.sms = notifier.sms({
          to: b.customerPhone,
          body: `Hi ${name}, your appointment on ${when} has been cancelled. Please rebook if needed. Ref: ${ref}`,
          variables: { name, resource: row.resourceName, when, ref },
          templateId,
        });
      }
    }
    if (b.customerPhone && row.enableWhatsapp) {
      sends.whatsapp = notifier.whatsApp({
        to: b.customerPhone,
        template: 'booking_cancelled',
        params: [name, when],
      });
    }
    return { found: true, channels: yield* sendChannels(sends) };
  });
}

function logFailures(event: string, bookingId: string, result: NoticeResult) {
  for (const [channel, outcome] of Object.entries(result.channels)) {
    if (outcome && 'error' in outcome)
      log.error(event, { bookingId, channel, status: outcome.status, err: outcome.error });
  }
}

async function runNotice(
  event: string,
  bookingId: string,
  effect: Effect.Effect<NoticeResult, never, Notifier>,
): Promise<NoticeResult> {
  try {
    const result = await appRuntime().runPromise(effect);
    logFailures(event, bookingId, result);
    return result;
  } catch (err) {
    log.error(event, { bookingId, err });
    return { found: false, channels: {} };
  }
}

export function notifyConfirmed(
  db: Db,
  bookingId: string,
  opts: ConfirmedOptions = {},
): Promise<NoticeResult> {
  return runNotice(
    'notify.confirmed_failed',
    bookingId,
    notifyConfirmedEffect(db, bookingId, opts),
  );
}

export function notifyCancelled(db: Db, bookingId: string): Promise<NoticeResult> {
  return runNotice('notify.cancelled_failed', bookingId, notifyCancelledEffect(db, bookingId));
}
