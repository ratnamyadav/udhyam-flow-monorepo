import { schema } from '@udyamflow/db';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { deleteAccount } from '../account/delete';
import { env } from '../env';
import { protectedProcedure, publicProcedure, router, tenantProcedure } from '../trpc';

export const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.session?.user ?? null),

  // Tells the sign-in / sign-up pages which social buttons to render. A
  // cheap boolean lookup — no provider secrets returned.
  providers: publicProcedure.query(() => ({
    google: !!env.GOOGLE_CLIENT_ID,
  })),

  // The caller's role in the org their tenant calls resolve to — lets the
  // UI hide owner/admin-only controls (the server enforces them anyway).
  // Also returns the workspace's name and slug (the booking link).
  activeMembership: tenantProcedure.query(async ({ ctx }) => {
    const [org] = await ctx.db
      .select({ name: schema.organization.name, slug: schema.organization.slug })
      .from(schema.organization)
      .where(eq(schema.organization.id, ctx.organizationId));
    return {
      organizationId: ctx.organizationId,
      role: ctx.role,
      organizationName: org?.name ?? '',
      organizationSlug: org?.slug ?? '',
    };
  }),

  listOrganizations: protectedProcedure.query(async ({ ctx }) => {
    const memberships = await ctx.db
      .select({
        organizationId: schema.member.organizationId,
        role: schema.member.role,
        organization: schema.organization,
      })
      .from(schema.member)
      .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
      .where(eq(schema.member.userId, ctx.session.user.id));
    return memberships;
  }),

  // Permanently deletes the signed-in user's account (required by the App
  // Store and Google Play). The client signs out afterwards.
  deleteAccount: protectedProcedure
    .input(z.object({ confirm: z.literal('DELETE') }))
    .mutation(({ ctx }) => deleteAccount(ctx.db, ctx.session.user.id)),
});
