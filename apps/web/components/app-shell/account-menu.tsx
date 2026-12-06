'use client';

import { useQueryClient } from '@tanstack/react-query';
import { signOut } from '@udyamflow/auth/client';
import { cn, Menu, Segmented } from '@udyamflow/ui';
import { CircleHelp, LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { initialsOf } from './workspace-mark';

const SUPPORT_EMAIL = 'udhyamflow@nextflytech.com';

type ThemeChoice = 'light' | 'dark' | 'system';

export function ThemeChoice({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const value = (mounted ? theme : 'system') as ThemeChoice;
  return (
    <Segmented<ThemeChoice>
      label="Theme"
      size="sm"
      className={className}
      value={value === 'light' || value === 'dark' ? value : 'system'}
      onChange={(v) => setTheme(v)}
      options={[
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
        { value: 'system', label: 'Auto' },
      ]}
    />
  );
}

export function AccountMenu({
  user,
  placement,
}: {
  user: { name: string | null; email: string };
  /** 'rail' opens upwards from the bottom of the desktop rail. */
  placement: 'rail' | 'bar';
}) {
  const queryClient = useQueryClient();
  const label = user.name ?? user.email;

  async function onSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOut().catch(() => {});
    window.location.assign('/sign-in');
  }

  return (
    <Menu
      label="Account menu"
      align={placement === 'rail' ? 'start' : 'end'}
      // The shared Menu only opens downwards; from the bottom of the rail it
      // has to open upwards.
      className={cn(
        placement === 'rail' &&
          'w-full [&>[role=menu]]:bottom-full [&>[role=menu]]:top-auto [&>[role=menu]]:mb-1.5 [&>[role=menu]]:mt-0 [&>[role=menu]]:w-[240px]',
      )}
      triggerClassName={cn(
        'flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] text-left hover:bg-surface-mute',
        placement === 'rail' ? 'h-12 w-full px-2' : 'size-11 justify-center',
      )}
      trigger={
        <>
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-mute font-display text-xs font-semibold text-ink"
          >
            {initialsOf(label)}
          </span>
          {placement === 'rail' ? (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{label}</span>
              {user.name ? (
                <span className="block truncate text-xs text-ink-soft">{user.email}</span>
              ) : null}
            </span>
          ) : null}
        </>
      }
      items={[
        {
          heading: (
            <span className="block min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{label}</span>
              {user.name ? <span className="block truncate">{user.email}</span> : null}
            </span>
          ),
        },
        {
          heading: (
            // Arrow keys belong to the theme choice here, not the menu.
            // biome-ignore lint/a11y/noStaticElementInteractions: keyboard containment only
            <span
              className="block pb-1 pt-1"
              onKeyDown={(e) => {
                if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End')
                  e.stopPropagation();
              }}
            >
              <span className="mb-1.5 block">Theme</span>
              <ThemeChoice className="w-full [&>button]:flex-1" />
            </span>
          ),
        },
        { separator: true },
        {
          label: 'Your account',
          icon: <UserRound />,
          href: '/settings/account',
          render: ({ children, ...p }) => (
            <Link href="/settings/account" {...p}>
              {children}
            </Link>
          ),
        },
        { label: 'Help', icon: <CircleHelp />, href: `mailto:${SUPPORT_EMAIL}` },
        { label: 'Sign out', icon: <LogOut />, onSelect: () => void onSignOut() },
      ]}
    />
  );
}
