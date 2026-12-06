'use client';

import { cn } from '@udyamflow/ui';
import { Building2, LayoutDashboard, ReceiptIndianRupee, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/organizations', label: 'Organizations', icon: Building2 },
  { href: '/dashboard/users', label: 'Users', icon: Users },
  { href: '/gst', label: 'GST limits', icon: ReceiptIndianRupee },
];

// Left rail on wide screens, a scrolling row of tabs under the top bar on
// phones. The current section is marked with aria-current.
export function StaffNav({ layout }: { layout: 'rail' | 'bar' }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Staff sections">
      <ul
        className={cn(
          layout === 'rail'
            ? 'flex flex-col gap-1'
            : 'flex gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none]',
        )}
      >
        {NAV.map(({ href, label, icon: Icon, exact }) => {
          const active = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-sm font-medium transition-colors lg:min-h-10',
                  active
                    ? 'bg-surface-mute text-ink'
                    : 'text-ink-mute hover:bg-surface-mute hover:text-ink',
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
