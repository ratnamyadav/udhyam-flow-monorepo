'use client';

import { buttonVariants, cn, Logo } from '@udyamflow/ui';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const ITEMS = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#templates', label: 'Templates' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/support', label: 'Support' },
];

export function MarketingNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close the phone menu whenever the route changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (href: string) => !href.includes('#') && pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="UdyamFlow home"
          className="shrink-0 rounded-[var(--radius-control)]"
        >
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={cn(
                'relative flex h-10 items-center rounded-[var(--radius-control)] px-3 text-sm transition-colors',
                isActive(item.href)
                  ? 'font-semibold text-ink after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:bg-brand'
                  : 'text-ink-mute hover:text-ink',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/sign-in"
            className="hidden h-10 items-center rounded-[var(--radius-control)] px-3 text-sm text-ink-mute hover:text-ink sm:flex"
          >
            Sign in
          </Link>
          <Link href="/sign-up" className={buttonVariants({ variant: 'brand', size: 'sm' })}>
            Start free
          </Link>
          <button
            ref={buttonRef}
            type="button"
            aria-expanded={open}
            aria-controls="marketing-menu"
            onClick={() => setOpen((o) => !o)}
            className="grid size-11 place-items-center rounded-[var(--radius-control)] text-ink hover:bg-surface-mute md:hidden"
          >
            {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            <span className="sr-only">{open ? 'Close menu' : 'Menu'}</span>
          </button>
        </div>
      </div>
      {open ? (
        <nav
          id="marketing-menu"
          aria-label="Main"
          className="border-t border-border bg-surface px-4 pb-4 pt-2 md:hidden"
        >
          <ul>
            {[...ITEMS, { href: '/sign-in', label: 'Sign in' }].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={cn(
                    'flex h-12 items-center border-b border-border text-base',
                    isActive(item.href)
                      ? 'font-semibold text-ink before:mr-3 before:h-5 before:w-1 before:rounded-full before:bg-brand'
                      : 'text-ink-mute',
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
