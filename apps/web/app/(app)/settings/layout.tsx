import type { ReactNode } from 'react';
import { SettingsRail } from '@/components/settings/settings-nav';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1440px] lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden border-r border-border lg:block">
        <div className="sticky top-0 max-h-dvh overflow-y-auto px-4 py-8">
          <SettingsRail />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
