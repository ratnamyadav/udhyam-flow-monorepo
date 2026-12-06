import { TRPCError } from '@trpc/server';
import { schema } from '@udyamflow/db';
import { deleteObject, isTenantLogoUrl, keyFromPublicUrl } from '@udyamflow/storage';
import { fontIdFrom, readableTextOn } from '@udyamflow/tokens';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { REDACTED_SECRET } from '../crypto';
import { log } from '../lib/log';
import { bookingLayout, fontId, hexColor } from '../lib/validate';
import { publicProcedure, router, tenantAdminProcedure, tenantProcedure } from '../trpc';

const profession = z.enum(['doctor', 'teacher', 'sports', 'salon', 'therapist', 'fitness']);

export const tenantRouter = router({
  // Public brand for a tenant's booking surfaces (mobile booking flow,
  // embeds). Only presentation fields — never payment config.
  publicBranding: publicProcedure
    .input(z.object({ orgSlug: z.string() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select({ org: schema.organization, settings: schema.tenantSettings })
        .from(schema.organization)
        .leftJoin(
          schema.tenantSettings,
          eq(schema.tenantSettings.organizationId, schema.organization.id),
        )
        .where(eq(schema.organization.slug, input.orgSlug));
      if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Business not found.' });
      const s = row.settings;
      const accent = s?.accent ?? '#0f766e';
      return {
        name: row.org.name,
        slug: row.org.slug,
        profession: s?.profession ?? 'doctor',
        logoText: s?.logoText ?? row.org.name.slice(0, 2).toUpperCase(),
        logoUrl: s?.logoUrl ?? null,
        accent,
        accentSoft: s?.accentSoft ?? '#ccfbf1',
        accentInk: s?.accentInk ?? '#134e4a',
        accentFg: readableTextOn(accent),
        radius: s?.radius ?? 8,
        fontDisplay: fontIdFrom(s?.fontDisplay),
        fontUi: fontIdFrom(s?.fontUi),
        bookingLayout: s?.bookingLayout ?? 'sidebar',
        bookingHeadline: s?.bookingHeadline ?? null,
        bookingIntro: s?.bookingIntro ?? null,
        publicPhone: s?.publicPhone ?? null,
        publicEmail: s?.publicEmail ?? null,
      };
    }),

  getSettings: tenantProcedure.query(async ({ ctx }) => {
    const [settings] = await ctx.db
      .select()
      .from(schema.tenantSettings)
      .where(eq(schema.tenantSettings.organizationId, ctx.organizationId));
    if (!settings) return null;
    // Never leak the encrypted Cashfree key back to the client — replace
    // with a sentinel the UI renders as "•••••• Saved". The payment router
    // reads the real value directly from the DB at checkout time.
    return {
      ...settings,
      // Normalized to font ids (older rows stored CSS stacks).
      fontDisplay: fontIdFrom(settings.fontDisplay),
      fontUi: fontIdFrom(settings.fontUi),
      cashfreeApiKey: settings.cashfreeApiKey ? REDACTED_SECRET : null,
    };
  }),

  updateSettings: tenantAdminProcedure
    .input(
      z.object({
        accent: hexColor.optional(),
        accentSoft: hexColor.optional(),
        accentInk: hexColor.optional(),
        radius: z.number().int().min(0).max(24).optional(),
        density: z.enum(['compact', 'comfortable']).optional(),
        fontDisplay: fontId.optional(),
        fontUi: fontId.optional(),
        bookingLayout: bookingLayout.optional(),
        // Booking page copy; null/empty = the profession's default wording.
        bookingHeadline: z.string().trim().max(120).nullable().optional(),
        bookingIntro: z.string().trim().max(600).nullable().optional(),
        // Shown to customers. Phone needs its country code so tap-to-call
        // works from anywhere; '' or null clears either.
        publicPhone: z
          .string()
          .trim()
          .max(24)
          .refine((v) => v === '' || /^\+[\d\s()-]+$/.test(v), {
            message: 'Start the phone number with its country code, like +91.',
          })
          .refine(
            (v) =>
              v === '' || (v.replace(/\D/g, '').length >= 8 && v.replace(/\D/g, '').length <= 15),
            {
              message: 'That phone number looks too short or too long.',
            },
          )
          .nullable()
          .optional(),
        publicEmail: z
          .union([
            z.literal(''),
            z
              .string()
              .trim()
              .toLowerCase()
              .email('Enter an email address like name@example.com.')
              .max(200),
          ])
          .nullable()
          .optional(),
        logoText: z.string().trim().min(1).max(4).optional(),
        // `null` clears the URL (revert to letter badge), undefined leaves it alone.
        logoUrl: z.string().url().nullable().optional(),
        profession: profession.optional(),
        templateId: profession.optional(),
        currency: z.enum(['USD', 'INR']).optional(),
        enableSms: z.boolean().optional(),
        // Customers' AI assistants can find and book this business (public MCP).
        assistantBooking: z.boolean().optional(),
        enableWhatsapp: z.boolean().optional(),
        // Payout accounts are deliberately absent: stripeAccountId is only
        // set by payment.connectStripe and the Cashfree vendor by
        // payment.connectCashfree — never by the client, or a tenant could
        // point its checkouts at someone else's account.
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const patch: typeof input = { ...input };
      if (patch.bookingHeadline === '') patch.bookingHeadline = null;
      if (patch.bookingIntro === '') patch.bookingIntro = null;
      if (patch.publicPhone === '') patch.publicPhone = null;
      if (patch.publicEmail === '') patch.publicEmail = null;

      // Logos must be files we stored for this org (via the presigned upload)
      // — not arbitrary external URLs.
      if (patch.logoUrl && !isTenantLogoUrl(ctx.organizationId, patch.logoUrl)) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Upload the logo through the branding page.',
        });
      }
      const [previous] =
        patch.logoUrl !== undefined
          ? await ctx.db
              .select({ logoUrl: schema.tenantSettings.logoUrl })
              .from(schema.tenantSettings)
              .where(eq(schema.tenantSettings.organizationId, ctx.organizationId))
          : [];

      await ctx.db
        .insert(schema.tenantSettings)
        .values({ organizationId: ctx.organizationId, ...patch })
        .onConflictDoUpdate({
          target: schema.tenantSettings.organizationId,
          set: { ...patch, updatedAt: new Date() },
        });

      // Replaced or removed logo: delete the old object (best effort).
      const oldKey = previous?.logoUrl ? keyFromPublicUrl(previous.logoUrl) : null;
      if (
        oldKey &&
        previous?.logoUrl !== patch.logoUrl &&
        isTenantLogoUrl(ctx.organizationId, previous!.logoUrl!)
      ) {
        await deleteObject(oldKey).catch((err) => log.error('tenant.logo_cleanup_failed', { err }));
      }
      return { ok: true };
    }),
});
