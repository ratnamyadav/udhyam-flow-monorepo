import type { TenantTheme } from '@udyamflow/tokens';
import { cn } from '@udyamflow/ui';
import type { ReactNode } from 'react';
import { publicThemeStyle } from '@/lib/theme';
import { BusinessContact } from './business-contact';
import { ForceLightScript } from './force-light-script';
import { PoweredBy } from './powered-by';
import { TenantMark } from './tenant-mark';

const WIDTH = { sm: 'max-w-[520px]', md: 'max-w-[720px]', lg: 'max-w-[1040px]' } as const;

/**
 * One shell for every customer-facing page that isn't the booking page
 * itself (confirmation, pay, checkout, manage, memberships): the tenant's
 * logo and name, their colours, fonts and radius, phone-first spacing, the
 * landmarks, and a small "Booking by UdyamFlow" line at the end.
 *
 * Pass `theme={null}` for the rare page that can't tell which business it
 * belongs to; it renders neutral.
 */
export function TenantShell({
  theme,
  density = 'comfortable',
  homeHref,
  width = 'sm',
  children,
}: {
  theme: TenantTheme | null;
  density?: 'compact' | 'comfortable';
  /** Where the logo goes; defaults to the tenant's booking page. */
  homeHref?: string;
  width?: keyof typeof WIDTH;
  children: ReactNode;
}) {
  const href = homeHref ?? (theme ? `/book/${theme.slug}` : undefined);
  return (
    <div
      className="flex min-h-dvh flex-col bg-bg text-ink"
      style={theme ? publicThemeStyle(theme) : undefined}
      data-density={density}
    >
      <ForceLightScript />
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      {theme ? (
        <header className="px-4 pt-4 pb-2 sm:px-6 sm:pt-8 sm:pb-4">
          <div className={cn('mx-auto', WIDTH[width])}>
            {href ? (
              <a
                href={href}
                className="inline-flex min-h-11 max-w-full items-center gap-3 rounded-[var(--radius-control)]"
              >
                <TenantMark theme={theme} />
                <span className="min-w-0 break-words font-display text-lg font-semibold leading-tight">
                  {theme.name}
                </span>
              </a>
            ) : (
              <div className="inline-flex items-center gap-3">
                <TenantMark theme={theme} />
                <span className="font-display text-lg font-semibold">{theme.name}</span>
              </div>
            )}
          </div>
        </header>
      ) : null}
      <main id="main" className="flex-1 px-4 pt-4 pb-10 sm:px-6 sm:pt-6">
        <div className={cn('mx-auto', WIDTH[width])}>{children}</div>
      </main>
      <footer className="px-4 pb-4 sm:px-6">
        <div className={cn('mx-auto grid gap-1', WIDTH[width])}>
          {theme ? (
            <BusinessContact
              phone={theme.phone}
              email={theme.email}
              lead={`Questions for ${theme.name}?`}
            />
          ) : null}
          <PoweredBy />
        </div>
      </footer>
    </div>
  );
}
