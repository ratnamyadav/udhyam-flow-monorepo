// Transactional outbox for notifications that must not be lost (booking
// confirmations, staff "new booking" pushes). The row is written as part of
// the state change that triggers it — before the confirming UPDATE, keyed so
// a webhook redelivery or retry can't add a second one — and delivered after
// the response, retried with backoff, and swept by the hourly cron. See
// packages/api/src/outbox.

import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { organization } from './org';

export const OUTBOX_KINDS = ['booking_confirmed', 'staff_new_booking'] as const;
export type OutboxKind = (typeof OUTBOX_KINDS)[number];

// `pending` (waiting or retrying), `sent`, `failed` (gave up: attempts
// exhausted or every channel rejected), `skipped` (no longer applies, e.g.
// the booking was cancelled before delivery).
export const OUTBOX_STATUSES = ['pending', 'sent', 'failed', 'skipped'] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

// Per-channel outcome of the latest attempt, e.g.
// { email: 'sent', sms: 'unavailable: MSG91 SMS failed (503)…' }.
export type OutboxResult = Record<string, string>;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '));

export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    // No FK: like invoices, delivery history outlives the booking row.
    bookingId: text('booking_id'),
    kind: text('kind').$type<OutboxKind>().notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').$type<OutboxStatus>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    result: jsonb('result').$type<OutboxResult>(),
    // Earliest next delivery. A claim pushes it forward by the lease, so a
    // crashed delivery is picked up again once the lease lapses.
    nextAttemptAt: timestamp('next_attempt_at').notNull().defaultNow(),
    claimedAt: timestamp('claimed_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    sentAt: timestamp('sent_at'),
  },
  (t) => [
    // Enqueue is idempotent: one row per kind per booking.
    uniqueIndex('notification_outbox_kind_booking_uniq')
      .on(t.kind, t.bookingId)
      .where(sql`booking_id IS NOT NULL`),
    index('notification_outbox_due_idx').on(t.nextAttemptAt).where(sql`status = 'pending'`),
    check('notification_outbox_status_check', sql`${t.status} IN (${inList(OUTBOX_STATUSES)})`),
  ],
);
