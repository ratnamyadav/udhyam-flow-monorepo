import { Logo } from '@udyamflow/ui';
import Link from 'next/link';

// Root not-found. Renders for any unmatched URL, including /book/<bad-slug>.
export default function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-bg px-4">
      <div className="w-full max-w-[460px]">
        <Link href="/" aria-label="UdyamFlow home">
          <Logo />
        </Link>
        <h1 className="mt-8 font-display text-3xl font-semibold leading-tight text-ink">
          There's no page at this address
        </h1>
        <p className="mt-3 text-base text-ink-mute">
          The link may be out of date. If it was a business's booking link, ask them for the current
          one.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-[var(--radius-control)] bg-ink px-4 text-sm font-medium text-surface hover:bg-ink/90 sm:h-10"
          >
            Go to UdyamFlow
          </Link>
          <Link
            href="/sign-in"
            className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-border-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-mute sm:h-10"
          >
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
