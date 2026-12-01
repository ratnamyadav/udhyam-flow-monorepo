import { schema } from '@udyamflow/db';
import { isMsg91Configured } from '@udyamflow/notifications';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../env';
import { isExpoPushToken } from '../push';
import { protectedProcedure, publicProcedure, router } from '../trpc';

// Surfaces server-side notification configuration to the UI so we can
// disable per-tenant SMS/WhatsApp toggles when the gateway isn't wired.
// Also stores the owner app's push tokens.

const pushTokenInput = z.object({
  token: z.string().max(200).refine(isExpoPushToken, 'Not an Expo push token.'),
});

export const notificationsRouter = router({
  status: publicProcedure.query(() => ({
    msg91: isMsg91Configured(),
    resend: !!env.RESEND_API_KEY,
  })),

  // Called by the mobile app after the user grants notification permission
  // (and on every launch, since tokens can rotate). A device's token moves
  // to whoever signed in on it last.
  registerPushToken: protectedProcedure
    .input(pushTokenInput.extend({ platform: z.enum(['ios', 'android']) }))
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      await ctx.db
        .insert(schema.pushToken)
        .values({ token: input.token, userId: ctx.user.id, platform: input.platform })
        .onConflictDoUpdate({
          target: schema.pushToken.token,
          set: { userId: ctx.user.id, platform: input.platform, updatedAt: now },
        });
      return { ok: true as const };
    }),

  // Sign-out: stop pushing this account's bookings to the device.
  unregisterPushToken: protectedProcedure.input(pushTokenInput).mutation(async ({ ctx, input }) => {
    await ctx.db
      .delete(schema.pushToken)
      .where(
        and(eq(schema.pushToken.token, input.token), eq(schema.pushToken.userId, ctx.user.id)),
      );
    return { ok: true as const };
  }),
});
