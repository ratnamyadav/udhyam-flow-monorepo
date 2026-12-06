'use client';

import { env } from '@udyamflow/env/next';
import { PROFESSIONS } from '@udyamflow/tokens';
import { buttonVariants, CopyField } from '@udyamflow/ui';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useOnboarding } from '@/components/onboarding/store';
import { StepGuard } from '@/components/onboarding/wizard-shell';

function bookingUrl(slug: string) {
  const base = (env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com').replace(/\/+$/, '');
  return `${base}/book/${slug}`;
}

export default function StepReady() {
  const { state, discard } = useOnboarding();
  // The saved draft is dropped when the owner leaves via one of the links
  // below (an explicit action), not on unmount — StrictMode's mount/unmount
  // double-invoke would otherwise wipe it while this page is showing. The
  // on-screen state stays, so the step guard doesn't bounce mid-navigation.
  const finish = discard;

  const profession = PROFESSIONS[state.templateId];
  const role = profession.resourceLabel.toLowerCase();
  const url = bookingUrl(state.slug);

  return (
    <StepGuard step="ready">
      <div className="max-w-2xl flex-1 px-4 py-8 sm:px-10 sm:py-12">
        <p className="text-sm text-ink-soft">Step 5 of 5</p>
        <h1 className="mt-1 font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
          {state.business ? `${state.business} is set up` : 'Your workspace is set up'}
        </h1>
        <p className="mt-3 max-w-[60ch] text-base text-ink-mute">
          One thing before customers can book: add the {profession.resourcePlural.toLowerCase()}{' '}
          they choose from, with their working hours. Then add the services you offer.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/settings/resources"
            onClick={finish}
            className={buttonVariants({ size: 'lg' })}
          >
            Add your first {role}
          </Link>
          <Link
            href="/dashboard"
            onClick={finish}
            className={buttonVariants({ variant: 'ghost', size: 'lg' })}
          >
            Go to dashboard
          </Link>
        </div>

        <section className="mt-12 border-t border-border pt-8">
          <h2 className="font-display text-lg font-semibold text-ink">Your booking link</h2>
          <p className="mt-1 text-sm text-ink-mute">
            Share it on WhatsApp, Instagram and your Google listing once your first {role} is added.
          </p>
          <CopyField value={url} label="Your booking link" className="mt-3 max-w-lg" />
          <a
            href={`/book/${state.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonVariants({ variant: 'link' })} mt-3`}
          >
            Open your booking page
            <ExternalLink aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </section>

        <p className="mt-10 text-sm text-ink-soft">
          Free for 6 months from today. No card on file.
        </p>
      </div>
    </StepGuard>
  );
}
