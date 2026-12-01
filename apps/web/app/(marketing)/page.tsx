import type { Metadata } from 'next';
import Link from 'next/link';
import { BrowserChrome } from '@/components/marketing/browser-chrome';
import { FeatureRow } from '@/components/marketing/feature-row';
import { HeroBookingPreview } from '@/components/marketing/hero-booking-preview';
import { LocationsPreview } from '@/components/marketing/locations-preview';
import { MarketingNav } from '@/components/marketing/marketing-nav';
import { Stat } from '@/components/marketing/stat';
import { TemplatesGrid } from '@/components/marketing/templates-grid';
import { ThemePreviewCard } from '@/components/marketing/theme-preview-card';
import { SiteFooter } from '@/components/site-footer';

export const metadata: Metadata = {
  title: 'UdyamFlow — Bookings, branded for the way you work',
  description:
    'One booking platform that adapts to doctors, tutors, courts, salons — pick a template, recolor it, and you’re taking bookings the same afternoon. Free for the first 6 months.',
  openGraph: {
    title: 'UdyamFlow — Bookings, branded',
    description:
      'A multi-tenant booking SaaS that looks like your business, not ours. Free for the first 6 months.',
    type: 'website',
    siteName: 'UdyamFlow',
  },
  twitter: { card: 'summary_large_image', title: 'UdyamFlow — Bookings, branded' },
};

export default function MarketingLandingPage() {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <MarketingNav activeHref="/" />

      <section className="px-4 sm:px-8 lg:px-14 pt-12 sm:pt-20 lg:pt-28 pb-20 max-w-[1280px] mx-auto">
        <div className="inline-flex items-center gap-2 text-xs text-ink-mute px-3 py-1 border border-border rounded-full bg-surface mb-8 font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Free for the first 6 months · No card required
        </div>

        <h1
          className="text-[42px] sm:text-[64px] lg:text-[84px] font-medium m-0 max-w-[980px] text-ink"
          style={{ lineHeight: 0.96, letterSpacing: '-2.6px', textWrap: 'balance' }}
        >
          Bookings, branded —
          <br />
          <span className="text-ink-mute">
            for the way{' '}
            <em
              className="not-italic"
              style={{
                fontFamily: 'var(--font-fraunces), Georgia, serif',
                fontStyle: 'italic',
                fontWeight: 400,
              }}
            >
              you
            </em>{' '}
            work.
          </span>
        </h1>

        <p className="text-[19px] leading-[1.55] text-ink-mute max-w-[620px] mt-8">
          One booking platform that adapts to{' '}
          <strong className="text-ink font-medium">doctors, tutors, courts, salons</strong> — or
          whatever you do. Pick a template, recolor it, and you're taking bookings the same
          afternoon.
        </p>

        <div className="flex flex-wrap gap-3 mt-10 items-center">
          <Link
            href="/sign-up"
            className="bg-ink text-bg px-5.5 py-3.5 rounded-lg text-[15px] font-medium hover:opacity-90"
          >
            Start free trial
          </Link>
          <Link
            href="/book/patel-clinic"
            className="border border-border-strong text-ink px-5 py-3 rounded-lg text-[15px] font-medium hover:bg-surface-mute"
          >
            See live demo
          </Link>
          <span className="text-[13px] text-ink-soft ml-2">· 5 minute setup</span>
        </div>

        <div className="mt-20 relative">
          <BrowserChrome url="udyamflow.com/book/patel-clinic">
            <HeroBookingPreview />
          </BrowserChrome>
          <div className="hidden sm:block absolute right-4 top-16 bg-surface border border-border rounded-xl px-4.5 py-3.5 text-xs shadow-[0_12px_32px_rgba(0,0,0,.06)]">
            <div className="text-ink-soft text-[11px] uppercase tracking-wider mb-1">This week</div>
            <div className="text-[28px] font-medium font-mono leading-none text-ink">148</div>
            <div className="text-ink-mute text-xs mt-1">bookings · ▲ 22% vs. last</div>
          </div>
        </div>
      </section>

      <TemplatesGrid />

      <section
        id="features"
        className="px-4 sm:px-8 lg:px-14 py-12 sm:py-20 lg:py-30 bg-surface border-y border-border scroll-mt-20"
      >
        <div className="max-w-[1280px] mx-auto">
          <h2
            className="text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.05] font-medium m-0 max-w-[700px] text-ink"
            style={{ letterSpacing: '-1.4px', textWrap: 'balance' }}
          >
            Your booking page should look like{' '}
            <em
              style={{
                fontFamily: 'var(--font-fraunces), Georgia, serif',
                fontWeight: 400,
                fontStyle: 'italic',
                color: 'var(--color-highlight)',
              }}
            >
              your business
            </em>
            , not ours.
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-8 lg:gap-20 mt-16 items-center">
            <ThemePreviewCard />
            <div>
              <FeatureRow
                num="01"
                title="Drop in your logo."
                body="Upload a PNG, JPEG, or WebP logo. We resize it for your booking page."
              />
              <FeatureRow
                num="02"
                title="Pick your colors."
                body="Pick a preset or enter your brand color — we derive a matching tint and text shade. Preview the result before saving."
              />
              <FeatureRow
                num="03"
                title="Choose a font pairing."
                body="Choose heading and body fonts from seven options, including Inter, Fraunces, and Playfair Display."
              />
              <FeatureRow
                num="04"
                title="Density and radius to taste."
                body="Compact medical, soft & rounded for spas, sharp for sports."
              />
            </div>
          </div>
        </div>
      </section>

      <section
        id="locations"
        className="px-4 sm:px-8 lg:px-14 py-12 sm:py-20 lg:py-30 max-w-[1280px] mx-auto scroll-mt-20"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 lg:gap-20">
          <div>
            <div
              className="text-xs uppercase tracking-wider mb-3.5 font-medium"
              style={{ color: 'var(--color-highlight)' }}
            >
              Multi-location
            </div>
            <h2
              className="text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.05] font-medium m-0 text-ink"
              style={{ letterSpacing: '-1.4px', textWrap: 'balance' }}
            >
              One account.
              <br />
              Every location.
            </h2>
            <p className="text-base text-ink-mute mt-5 leading-relaxed max-w-[460px]">
              Add every branch to one workspace. Each location has its own timezone, currency, and
              bookable resources — doctors, courts, stylists — each with their own weekly hours.
              Pick a location on the dashboard to see its day.
            </p>
            <div className="mt-9 flex flex-wrap gap-6">
              <Stat n="∞" l="No cap on locations" />
              <Stat n="4" l="Service currencies" />
              <Stat n="6" l="Templates" />
            </div>
          </div>
          <LocationsPreview />
        </div>
      </section>

      <section className="px-4 sm:px-8 lg:px-14 py-12 sm:py-20 lg:py-30 bg-ink text-bg">
        <div className="max-w-[1100px] mx-auto text-center">
          <div className="text-xs uppercase tracking-wider mb-4 font-medium text-white/50">
            Simple pricing
          </div>
          <h2
            className="text-[40px] sm:text-[56px] m-0 font-medium"
            style={{ lineHeight: 1.02, letterSpacing: '-1.6px', textWrap: 'balance' }}
          >
            Free for six months.
            <br />
            <span className="text-white/50">Then $10 per location.</span>
          </h2>
          <p className="text-base text-white/60 mt-6 leading-relaxed max-w-[540px] mx-auto">
            No per-booking fees. No per-staff fees. No lock-in — cancel any time.
          </p>
          <div className="flex flex-wrap gap-3 mt-10 justify-center">
            <Link
              href="/sign-up"
              className="bg-bg text-ink px-5.5 py-3.5 rounded-lg text-[15px] font-medium hover:opacity-90"
            >
              Start free trial
            </Link>
            <Link
              href="/pricing"
              className="border border-white/20 text-bg px-5 py-3 rounded-lg text-[15px] font-medium hover:bg-white/10"
            >
              See full pricing →
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
