import 'server-only';
import { db, schema } from '@udyamflow/db';
import type { TenantTheme } from '@udyamflow/tokens';
import { eq } from 'drizzle-orm';
import { cache } from 'react';
import { settingsToTheme } from '@/lib/theme';

// Resolves a tenant (organization + branding) for the public, customer-facing
// pages: booking, confirmation, memberships, pay, manage-booking. Cached per
// request so generateMetadata and the page share one lookup.

export type PublicTenant = {
  org: typeof schema.organization.$inferSelect;
  settings: typeof schema.tenantSettings.$inferSelect | null;
  theme: TenantTheme;
  density: 'compact' | 'comfortable';
};

function build(
  org: typeof schema.organization.$inferSelect,
  settings: typeof schema.tenantSettings.$inferSelect | undefined,
): PublicTenant {
  return {
    org,
    settings: settings ?? null,
    theme: settingsToTheme({
      org: { id: org.id, name: org.name, slug: org.slug, logo: org.logo },
      settings: settings ?? null,
    }),
    density: settings?.density === 'compact' ? 'compact' : 'comfortable',
  };
}

export const loadPublicTenant = cache(async (orgSlug: string): Promise<PublicTenant | null> => {
  const [row] = await db
    .select({ org: schema.organization, settings: schema.tenantSettings })
    .from(schema.organization)
    .leftJoin(
      schema.tenantSettings,
      eq(schema.tenantSettings.organizationId, schema.organization.id),
    )
    .where(eq(schema.organization.slug, orgSlug));
  return row ? build(row.org, row.settings ?? undefined) : null;
});

export const loadPublicTenantById = cache(async (orgId: string): Promise<PublicTenant | null> => {
  const [row] = await db
    .select({ org: schema.organization, settings: schema.tenantSettings })
    .from(schema.organization)
    .leftJoin(
      schema.tenantSettings,
      eq(schema.tenantSettings.organizationId, schema.organization.id),
    )
    .where(eq(schema.organization.id, orgId));
  return row ? build(row.org, row.settings ?? undefined) : null;
});
