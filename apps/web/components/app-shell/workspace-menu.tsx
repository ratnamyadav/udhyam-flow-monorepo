'use client';

import { useQueryClient } from '@tanstack/react-query';
import { authClient } from '@udyamflow/auth/client';
import { readableTextOn } from '@udyamflow/tokens';
import { cn, Menu, type MenuItem, useToast } from '@udyamflow/ui';
import { ChevronsUpDown, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTransition } from 'react';
import { errorMessage } from '@/lib/errors';
import { WorkspaceMark } from './workspace-mark';

export type OrgOption = {
  id: string;
  name: string;
  slug: string;
  logo: string;
  logoUrl?: string | null;
  accent: string;
};

// Workspace (organization) switcher — not to be confused with a business's
// physical locations, which have their own switcher.
export function WorkspaceMenu({
  orgs,
  activeOrgId,
  compact,
}: {
  orgs: OrgOption[];
  activeOrgId: string;
  compact?: boolean;
}) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [switching, startTransition] = useTransition();
  const active = orgs.find((o) => o.id === activeOrgId) ?? orgs[0];

  function switchOrg(id: string) {
    if (id === activeOrgId) return;
    startTransition(async () => {
      try {
        await queryClient.cancelQueries();
        const res = await authClient.organization.setActive({ organizationId: id });
        if (res.error) {
          toast.error(errorMessage(res.error, "Couldn't switch workspace. Try again."));
          return;
        }
        queryClient.clear();
        // Settings pages and details belong to the old workspace; land on a
        // page that exists in every workspace.
        const keep = ['/dashboard', '/bookings', '/customers', '/settings'].find(
          (p) => pathname === p,
        );
        window.location.assign(keep ?? '/dashboard');
      } catch (e) {
        toast.error(errorMessage(e, "Couldn't switch workspace. Try again."));
      }
    });
  }

  const items: MenuItem[] = [
    { heading: 'Workspaces' },
    ...orgs.map<MenuItem>((o) => ({
      label: o.name,
      current: o.id === activeOrgId,
      icon: (
        <WorkspaceMark
          logoUrl={o.logoUrl}
          text={o.logo}
          accent={o.accent}
          accentFg={readableTextOn(o.accent)}
          className="size-6"
        />
      ),
      onSelect: () => switchOrg(o.id),
    })),
    { separator: true },
    {
      label: 'New workspace',
      icon: <Plus />,
      href: '/onboarding/account',
      render: ({ children, ...p }) => (
        <Link href="/onboarding/account" {...p}>
          {children}
        </Link>
      ),
    },
  ];

  return (
    <Menu
      label={`Workspace: ${active?.name ?? ''}. Switch workspace`}
      align="start"
      items={items}
      className={cn('min-w-0', compact ? 'max-w-[60vw]' : 'w-full')}
      triggerClassName={cn(
        'flex w-full min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] text-left hover:bg-surface-mute disabled:opacity-60',
        compact ? 'h-11 px-1.5' : 'h-12 px-2',
      )}
      trigger={
        <>
          <WorkspaceMark logoUrl={active?.logoUrl} text={active?.logo ?? '?'} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">
              {active?.name ?? 'Workspace'}
            </span>
            {!compact ? (
              <span className="block truncate text-xs text-ink-soft">
                {switching ? 'Switching…' : orgs.length > 1 ? 'Switch workspace' : 'Your workspace'}
              </span>
            ) : null}
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-ink-soft" />
        </>
      }
    />
  );
}
