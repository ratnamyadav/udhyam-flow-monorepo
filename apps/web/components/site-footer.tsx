import { Logo } from '@udyamflow/ui';
import Link from 'next/link';

// Public footer for the marketing pages. LEGAL_LINKS, NEXTFLY_URL,
// COPYRIGHT_TEXT and CopyrightLine are reused by the auth pages.
export const LEGAL_LINKS = [
  { label: 'Privacy', href: '/legal/privacy' },
  { label: 'Terms', href: '/legal/terms' },
  { label: 'Cancellation and refunds', href: '/legal/cancellation' },
  { label: 'Support', href: '/support' },
] as const;

export const NEXTFLY_URL = 'https://nextflytech.com';
export const COPYRIGHT_TEXT = 'Made in India by Nextfly Technologies';

export function CopyrightLine({ className }: { className?: string }) {
  return (
    <span className={className}>
      Made in India by{' '}
      <a
        href={NEXTFLY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-border-strong underline-offset-2 hover:text-ink hover:decoration-ink"
      >
        Nextfly Technologies
      </a>
    </span>
  );
}

const PRODUCT_LINKS = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Templates', href: '/#templates' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Start free', href: '/sign-up' },
  { label: 'Sign in', href: '/sign-in' },
];

const POLICY_LINKS = [
  ...LEGAL_LINKS.filter((l) => l.href !== '/support'),
  { label: 'Delete your account', href: '/legal/delete-account' },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6">
        <div>
          <Logo />
          <p className="mt-3 max-w-[36ch] text-sm text-ink-mute">
            The appointment book for clinics, salons, courts and tutors. Free for 6 months.
          </p>
          <CopyrightLine className="mt-4 block text-sm text-ink-soft" />
        </div>
        <FooterList title="Product" links={PRODUCT_LINKS} />
        <FooterList
          title="Help and policies"
          links={[{ label: 'Support', href: '/support' }, ...POLICY_LINKS]}
        />
      </div>
    </footer>
  );
}

function FooterList({
  title,
  links,
}: {
  title: string;
  links: ReadonlyArray<{ label: string; href: string }>;
}) {
  return (
    <nav aria-label={title}>
      <h2 className="font-display text-sm font-semibold text-ink">{title}</h2>
      <ul className="mt-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="flex min-h-10 items-center text-sm text-ink-mute hover:text-ink sm:min-h-8"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
