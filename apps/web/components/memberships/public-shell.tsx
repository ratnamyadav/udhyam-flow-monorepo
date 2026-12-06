import 'server-only';
import type { TenantTheme } from '@udyamflow/tokens';
import { buttonVariants } from '@udyamflow/ui';
import { OutcomeCard } from '@/components/public/outcome-card';
import { TenantShell } from '@/components/public/tenant-shell';
import { loadPublicTenant as loadTenant } from '@/lib/public-tenant';

// Shared bits for the public /book/[orgSlug]/memberships/* pages, on the
// same tenant shell as every other customer-facing page.

export async function loadPublicTenant(orgSlug: string) {
  const tenant = await loadTenant(orgSlug);
  return tenant ? { org: tenant.org, theme: tenant.theme, density: tenant.density } : null;
}

export function PublicShell({
  theme,
  density,
  width = 'md',
  children,
}: {
  theme: TenantTheme;
  /** Kept for existing callers; the logo links to the booking page. */
  orgSlug?: string;
  density?: 'compact' | 'comfortable';
  width?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}) {
  return (
    <TenantShell theme={theme} density={density} width={width}>
      {children}
    </TenantShell>
  );
}

export function NoticeCard({
  title,
  body,
  href,
  cta,
  children,
}: {
  title: string;
  body: React.ReactNode;
  href?: string;
  cta?: string;
  /** Extra content under the action (e.g. an auto-refresh status line). */
  children?: React.ReactNode;
  /** Kept for existing callers; styling comes from the shell's CSS variables. */
  theme?: TenantTheme;
}) {
  return (
    <OutcomeCard
      title={title}
      action={
        href && cta ? (
          <a href={href} className={buttonVariants({ variant: 'accent', size: 'lg' })}>
            {cta}
          </a>
        ) : undefined
      }
    >
      {body}
      {children}
    </OutcomeCard>
  );
}
