// Expo push tokens for the owner app. One row per device; a token moves to
// whoever signs in on that device last. Pushes go to every member of the
// booking's organization who has a token.

import { index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth';

export const pushToken = pgTable(
  'push_token',
  {
    // ExponentPushToken[…]
    token: text('token').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [index('push_token_user_idx').on(t.userId)],
);
