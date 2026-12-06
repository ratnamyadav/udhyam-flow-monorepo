import { Logo } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { AuthAside } from '@/components/auth/auth-aside';
import { CopyrightLine } from '@/components/site-footer';

const FACTS = [
  'Free for 6 months from the day you create your workspace.',
  'No passwords. We email you a 6-digit code to sign in.',
  'Customers book and pay from your link. You see it here.',
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside className="hidden flex-col justify-between gap-10 border-r border-border bg-surface p-10 lg:flex">
        <Link href="/" aria-label="UdyamFlow home" className="w-fit">
          <Logo />
        </Link>
        <div>
          <AuthAside />
          <ul className="mt-8 max-w-md space-y-3">
            {FACTS.map((f) => (
              <li key={f} className="flex gap-3 text-base text-ink">
                <Check aria-hidden className="mt-1 size-4 shrink-0 text-success" />
                {f}
              </li>
            ))}
          </ul>
        </div>
        <CopyrightLine className="text-sm text-ink-soft" />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex h-16 items-center border-b border-border bg-surface px-4 lg:hidden">
          <Link href="/" aria-label="UdyamFlow home">
            <Logo />
          </Link>
        </header>
        <main
          id="main"
          className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
