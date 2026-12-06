import { db, schema } from '@udyamflow/db';
import { and, eq, inArray } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app-shell/app-shell';
import type { WorkspaceRole } from '@/components/app-shell/workspace-context';
import { listMyOrganizations, requireSession } from '@/lib/auth-server';
import { settingsToTheme } from '@/lib/theme';

// Server-side authed shell. Resolves the active org, the caller's role in it,
// tenantSettings for theming and the full org list for the workspace
// switcher in one pass. Sends users without any org to onboarding.
export default async function AuthedAppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const orgs = await listMyOrganizations();

  if (orgs.length === 0) redirect('/onboarding/account');

  const activeOrgId = session.session.activeOrganizationId ?? orgs[0]?.id ?? null;
  const activeOrg = orgs.find((o) => o.id === activeOrgId) ?? orgs[0]!;

  const orgIds = orgs.map((o) => o.id);
  const [allSettings, [membership]] = await Promise.all([
    db
      .select()
      .from(schema.tenantSettings)
      .where(inArray(schema.tenantSettings.organizationId, orgIds)),
    // The role decides what the shell and pages offer. Resolved here so the
    // first paint is right for owners and members alike (the server checks
    // every mutation again regardless).
    db
      .select({ role: schema.member.role })
      .from(schema.member)
      .where(
        and(
          eq(schema.member.userId, session.user.id),
          eq(schema.member.organizationId, activeOrg.id),
        ),
      )
      .limit(1),
  ]);
  const settingsByOrgId = new Map(allSettings.map((s) => [s.organizationId, s]));
  const activeSettings = settingsByOrgId.get(activeOrg.id) ?? null;

  const theme = settingsToTheme({
    org: {
      id: activeOrg.id,
      name: activeOrg.name,
      slug: activeOrg.slug,
      logo: activeOrg.logo ?? null,
    },
    settings: activeSettings,
  });

  const orgsForSwitcher = orgs.map((o) => {
    const s = settingsByOrgId.get(o.id);
    return {
      id: o.id,
      name: o.name,
      slug: o.slug,
      logo: s?.logoText ?? o.logo ?? o.name.slice(0, 2).toUpperCase(),
      logoUrl: s?.logoUrl ?? null,
      accent: s?.accent ?? theme.accent,
    };
  });

  const role = (membership?.role ?? 'member') as WorkspaceRole;
  return (
    <AppShell
      theme={theme}
      orgs={orgsForSwitcher}
      workspace={{
        organizationId: activeOrg.id,
        name: activeOrg.name,
        slug: activeOrg.slug,
        role,
        isAdmin: role === 'owner' || role === 'admin',
        platformStaff: (session.user as { role?: string }).role === 'admin',
        user: { name: session.user.name || null, email: session.user.email },
      }}
    >
      {children}
    </AppShell>
  );
}

// Avoid statically rendering the authed shell — every request needs a session.
export const dynamic = 'force-dynamic';
