import type { ReactNode } from 'react';

// Header used by every Settings page: where you are, the page title, and an
// optional one-paragraph explanation.
export function SettingsHeader({
  section,
  title,
  children,
}: {
  section: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-8">
      <div className="text-[11px] text-ink-soft uppercase tracking-wider mb-2 font-mono">
        Settings · {section}
      </div>
      <h1 className="text-[32px] font-medium tracking-tight text-ink">{title}</h1>
      {children ? (
        <div className="text-[14px] text-ink-mute mt-2 max-w-[640px] space-y-2">{children}</div>
      ) : null}
    </div>
  );
}

/** Page frame shared by the Settings pages. */
export const SETTINGS_PAGE = 'px-4 sm:px-8 lg:px-12 py-8 sm:py-10 max-w-[1280px] mx-auto';
