'use client';

import { cn, Notice, PageHeader } from '@udyamflow/ui';
import { ArrowLeft, ChevronRight, Lock } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SETTINGS_GROUPS, settingsPage } from './nav';

function isCurrent(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The grouped rail beside every Settings page (desktop only). */
export function SettingsRail() {
  const pathname = usePathname();
  const { isAdmin } = useWorkspace();
  return (
    <nav aria-label="Settings" className="space-y-6">
      {SETTINGS_GROUPS.map((group) => (
        <div key={group.title}>
          <h2 className="mb-1.5 px-3 text-sm font-medium text-ink-soft">{group.title}</h2>
          <ul className="space-y-0.5">
            {group.pages.map((p) => {
              const current = isCurrent(pathname, p.href);
              return (
                <li key={p.href}>
                  <Link
                    href={p.href}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'flex min-h-9 items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-1.5 text-sm',
                      current
                        ? 'bg-surface-mute font-medium text-ink'
                        : 'text-ink-mute hover:bg-surface-mute hover:text-ink',
                    )}
                  >
                    {p.title}
                    {p.adminOnly && !isAdmin ? (
                      <Lock aria-label="Admins only" className="size-3.5 shrink-0 text-ink-soft" />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** The Settings index: every page with a line saying what it's for. */
export function SettingsIndex() {
  const { isAdmin } = useWorkspace();
  return (
    <div className="space-y-8">
      {SETTINGS_GROUPS.map((group) => (
        <section key={group.title} aria-labelledby={`settings-${group.title}`}>
          <h2
            id={`settings-${group.title}`}
            className="mb-2 font-display text-lg font-semibold text-ink"
          >
            {group.title}
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-container)] border border-border bg-surface">
            {group.pages.map((p) => (
              <li key={p.href}>
                <Link
                  href={p.href}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-mute"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      {p.title}
                      {p.adminOnly && !isAdmin ? (
                        <span className="inline-flex items-center gap-1 text-sm font-normal text-ink-soft">
                          <Lock aria-hidden className="size-3.5" />
                          Admins only
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-sm text-ink-mute">{p.description}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-soft" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Title block for a Settings page: the same name as in the rail, a back
 * link to the index on phones, and a note for members on admin-only pages.
 */
export function SettingsPageHeader({
  href,
  description,
  actions,
  memberNote,
}: {
  href: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** What members can't do here, e.g. "add or edit locations". */
  memberNote?: string;
}) {
  const page = settingsPage(href);
  const { isAdmin } = useWorkspace();
  return (
    <>
      <PageHeader
        back={
          <Link
            href="/settings"
            className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:text-ink hover:underline lg:hidden"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Settings
          </Link>
        }
        title={page.title}
        description={description ?? page.description}
        actions={actions}
      />
      {memberNote && !isAdmin ? (
        <Notice tone="neutral" title="Only owners and admins can change this" className="mb-6">
          You can see everything here, but you can't {memberNote}. Ask an owner or admin of this
          workspace.
        </Notice>
      ) : null}
    </>
  );
}
