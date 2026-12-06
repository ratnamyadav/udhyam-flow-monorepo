import { Logo } from '@udyamflow/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { OnboardingProvider } from '@/components/onboarding/store';
import { StepRail } from '@/components/onboarding/wizard-shell';

export const metadata: Metadata = {
  title: 'Set up your workspace',
  robots: { index: false },
};

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <OnboardingProvider>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="min-h-dvh bg-bg text-ink md:grid md:grid-cols-[260px_minmax(0,1fr)]">
        <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2 md:hidden">
          <Link href="/" aria-label="UdyamFlow home">
            <Logo mark />
          </Link>
          <StepRail compact />
        </header>
        <aside className="hidden border-r border-border bg-surface md:block">
          <div className="sticky top-0 flex h-dvh flex-col p-6">
            <Link href="/" aria-label="UdyamFlow home" className="w-fit">
              <Logo />
            </Link>
            <div className="mt-10">
              <StepRail />
            </div>
            <p className="mt-auto text-sm text-ink-soft">
              You can change all of this later in Settings.
            </p>
          </div>
        </aside>
        <main id="main" className="flex min-h-[calc(100dvh-61px)] flex-col md:min-h-dvh">
          {children}
        </main>
      </div>
    </OnboardingProvider>
  );
}
