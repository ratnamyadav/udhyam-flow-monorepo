import { env } from '@udyamflow/env/next';
import { formatDuration, PROFESSIONS, TEMPLATES } from '@udyamflow/tokens';
import { buttonVariants } from '@udyamflow/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Faq, FaqJsonLd, LANDING_FAQ } from '@/components/marketing/faq';
import { HeroBook } from '@/components/marketing/hero-book';
import {
  InvoiceFragment,
  LocationsFragment,
  PayFragment,
  ReminderFragment,
  ShareLinkFragment,
} from '@/components/marketing/owner-fragments';
import { PriceTimeline } from '@/components/marketing/price-timeline';

export const metadata: Metadata = {
  title: { absolute: 'UdyamFlow: online booking for clinics, salons, courts and tutors' },
  description:
    'Share one booking link. Customers pick a time and pay by UPI or card, get WhatsApp reminders, and the booking lands in your appointment book. Free for 6 months.',
  alternates: { canonical: '/' },
};

const HOST = (env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com')
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');

export default function LandingPage() {
  return (
    <>
      <FaqJsonLd items={LANDING_FAQ} />
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
        <h1 className="max-w-[15ch] font-display text-3xl font-extrabold leading-[0.95] tracking-tight text-ink [font-stretch:110%] sm:text-4xl sm:stretch-wide lg:max-w-[18ch]">
          The appointment book that fills itself
        </h1>
        <p className="mt-5 max-w-[60ch] text-lg text-ink-mute">
          Share your booking link on WhatsApp, Instagram or Google. Customers pick a time and pay by
          UPI or card, and the booking is in your day before you look up.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link href="/sign-up" className={buttonVariants({ variant: 'brand', size: 'lg' })}>
            Start free
          </Link>
          <Link href="/pricing" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
            See pricing
          </Link>
        </div>
        <p className="mt-3 text-sm text-ink-soft">
          Free for 6 months. Then ₹299 per location a month in India, or $10 elsewhere.
        </p>
        <HeroBook />
      </section>

      <section id="how-it-works" className="scroll-mt-20 border-t border-border bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="max-w-[24ch] font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
            What changes when you take bookings here
          </h2>
          <div className="mt-10 divide-y divide-border border-y border-border">
            <Step
              title="One link, wherever customers find you"
              body="You get a booking page at your own link. Put it in your WhatsApp Business profile, your Instagram bio and your Google listing. Each place gets its own tagged link, so you can see which one brings bookings."
            >
              <ShareLinkFragment host={HOST} />
            </Step>
            <Step
              title="Customers pick a time and pay up front"
              body="They choose the service, the person and a free time, then pay by UPI or card through Cashfree, or by card through Stripe. The slot is held while they pay, so two people can't book the same time."
            >
              <PayFragment />
            </Step>
            <Step
              title="Reminders go out on WhatsApp"
              body="Customers get a confirmation and a reminder about a day before, on WhatsApp or SMS. If they reply Cancel, the slot opens up again. If they ask to reschedule, you get an alert on your phone."
            >
              <ReminderFragment />
            </Step>
            <Step
              title="GST invoices without retyping"
              body="Paid bookings can raise a GST invoice on their own, using the built-in invoices or Zoho Books, FreshBooks or Stripe Invoicing. Your accountant gets a GST CSV or a TallyPrime file."
            >
              <InvoiceFragment />
            </Step>
            <Step
              title="Every branch in one workspace"
              body="Add each location with its own timezone, currency, team and working hours. Switch between them from the dashboard, and give your team their own sign-in."
            >
              <LocationsFragment />
            </Step>
          </div>
        </div>
      </section>

      <section id="templates" className="scroll-mt-20 border-t border-border">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1fr_2fr]">
          <div>
            <h2 className="font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
              Starts out speaking your trade
            </h2>
            <p className="mt-4 max-w-[48ch] text-base text-ink-mute">
              Pick a template when you sign up. It names your columns the way you do and sets a
              sensible slot length. Change any of it later, and add your own colours and logo.
            </p>
          </div>
          <ul className="border-t border-border">
            {TEMPLATES.map((t) => {
              const p = PROFESSIONS[t.id];
              return (
                <li
                  key={t.id}
                  className="grid gap-x-6 gap-y-1 border-b border-border py-4 sm:grid-cols-[1.3fr_1fr_auto] sm:items-baseline"
                >
                  <div>
                    <p className="font-display text-lg font-semibold text-ink">{t.title}</p>
                    <p className="text-sm text-ink-mute">{t.tagline}</p>
                  </div>
                  <p className="text-sm text-ink-mute">
                    Columns are <span className="text-ink">{p.resourcePlural.toLowerCase()}</span>
                  </p>
                  <p className="font-display text-sm font-semibold tabular-nums text-ink">
                    {formatDuration(p.slotDuration)} {p.slotLabel.toLowerCase()}s
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="border-t border-border bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
            Free for six months, then per location
          </h2>
          <PriceTimeline className="mt-8" />
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/sign-up" className={buttonVariants({ variant: 'brand', size: 'lg' })}>
              Start free
            </Link>
            <Link href="/pricing" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              How pricing works
            </Link>
          </div>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1fr_2fr]">
          <h2 className="font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
            Questions owners ask
          </h2>
          <Faq items={LANDING_FAQ} />
        </div>
      </section>
    </>
  );
}

function Step({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className="grid gap-6 py-10 md:grid-cols-2 md:items-center md:gap-12">
      <div>
        <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
        <p className="mt-3 max-w-[52ch] text-base text-ink-mute">{body}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
