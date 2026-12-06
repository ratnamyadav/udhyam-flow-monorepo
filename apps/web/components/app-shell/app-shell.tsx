'use client';

import { type TenantTheme, tenantThemeToCssVars } from '@udyamflow/tokens';
import { cn, LogoMark } from '@udyamflow/ui';
import { CalendarDays, ListChecks, Settings, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext } from 'react';
import { TenantThemeProvider } from '@/components/theme/tenant-theme-provider';
import { AccountMenu } from './account-menu';
import { LocationProvider } from './location-context';
import { LocationSwitcher } from './location-switcher';
import { type Workspace, WorkspaceProvider } from './workspace-context';
import { type OrgOption, WorkspaceMenu } from './workspace-menu';

export type { OrgOption } from './workspace-menu';

// The active workspace's theme as resolved by the (app) layout — name, slug,
// saved colors. Lets client pages (e.g. Settings → Branding) link to the
// public booking page without another round-trip.
const ActiveThemeContext = createContext<TenantTheme | null>(null);

export function useActiveTheme() {
  return useContext(ActiveThemeContext);
}

const NAV = [
  { href: '/dashboard', label: 'Today', icon: CalendarDays },
  { href: '/bookings', label: 'Bookings', icon: ListChecks },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

function isActive(pathname: string | null, href: string) {
  return !!pathname && (pathname === href || pathname.startsWith(`${href}/`));
}

export function AppShell({
  theme,
  orgs,
  workspace,
  children,
}: {
  theme: TenantTheme;
  orgs: OrgOption[];
  workspace: Workspace;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <TenantThemeProvider theme={theme} density="comfortable">
      <ActiveThemeContext.Provider value={theme}>
        <WorkspaceProvider value={workspace}>
          <LocationProvider orgId={workspace.organizationId}>
            {/* Tenant vars inline too, so the server-rendered first paint is
                already branded — TenantThemeProvider only reaches <html>
                after hydration. */}
            <div className="min-h-dvh bg-bg" style={tenantThemeToCssVars(theme)}>
              <a
                href="#main"
                className="sr-only z-[70] rounded-[var(--radius-control)] bg-ink px-4 py-2 text-sm font-medium text-surface focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
              >
                Skip to content
              </a>

              {/* Desktop rail */}
              <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface lg:flex">
                <div className="px-3 pb-2 pt-3">
                  <WorkspaceMenu orgs={orgs} activeOrgId={workspace.organizationId} />
                </div>
                <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
                  <ul className="space-y-0.5">
                    {NAV.map((item) => {
                      const active = isActive(pathname, item.href);
                      const Icon = item.icon;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              'flex h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm transition-colors',
                              active
                                ? 'bg-surface-mute font-semibold text-ink'
                                : 'text-ink-mute hover:bg-surface-mute hover:text-ink',
                            )}
                          >
                            <Icon aria-hidden className="size-[18px] shrink-0" />
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-5">
                    <LocationSwitcher variant="rail" />
                  </div>
                </nav>
                <div className="border-t border-border px-3 py-2">
                  <AccountMenu user={workspace.user} placement="rail" />
                  <div className="flex items-center gap-2 px-2 pb-1 pt-2 text-xs text-ink-soft">
                    <LogoMark className="size-4" />
                    UdyamFlow
                  </div>
                </div>
              </aside>

              {/* Phone / tablet top bar */}
              <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-surface px-2 lg:hidden">
                <WorkspaceMenu orgs={orgs} activeOrgId={workspace.organizationId} compact />
                <div className="flex shrink-0 items-center">
                  <LocationSwitcher variant="bar" />
                  <AccountMenu user={workspace.user} placement="bar" />
                </div>
              </header>

              <main id="main" tabIndex={-1} className="pb-24 outline-none lg:pb-0 lg:pl-60">
                {children}
              </main>

              {/* Phone / tablet tab bar */}
              <nav
                aria-label="Main"
                className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
              >
                {NAV.map((item) => {
                  const active = isActive(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex h-16 flex-col items-center justify-center gap-1 text-xs',
                        active ? 'font-semibold text-ink' : 'text-ink-mute',
                      )}
                    >
                      <Icon
                        aria-hidden
                        className={cn('size-5', active ? 'text-ink' : 'text-ink-soft')}
                      />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </LocationProvider>
        </WorkspaceProvider>
      </ActiveThemeContext.Provider>
    </TenantThemeProvider>
  );
}
