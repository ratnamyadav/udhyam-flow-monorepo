import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Faq, FaqJsonLd, PRICING_FAQ } from '@/components/marketing/faq';
import { PricingPlan, type Region } from '@/components/marketing/pricing-plan';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Free for 6 months from the day you create your workspace. Then ₹299 per location a month in India, or $10 per location a month elsewhere. Every feature included.',
  alternates: { canonical: '/pricing' },
};

// First guess at the visitor's region from what the host tells us; the
// client refines it from the browser's timezone.
async function regionFromRequest(): Promise<Region> {
  const h = await headers();
  const country = (h.get('x-vercel-ip-country') ?? h.get('cf-ipcountry') ?? '').toUpperCase();
  if (country) return country === 'IN' ? 'IN' : 'GLOBAL';
  const lang = h.get('accept-language') ?? '';
  return /\b(?:[a-z]{2}-IN|hi|mr|ta|te|kn|ml|bn|gu|pa)\b/i.test(lang) ? 'IN' : 'GLOBAL';
}

export default async function PricingPage() {
  const initialRegion = await regionFromRequest();
  return (
    <>
      <FaqJsonLd items={PRICING_FAQ} />
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
        <h1 className="max-w-[18ch] font-display text-3xl font-extrabold leading-[0.95] tracking-tight text-ink [font-stretch:110%] sm:text-4xl sm:stretch-wide">
          Six months free, then one price per location
        </h1>
        <p className="mt-5 max-w-[60ch] text-lg text-ink-mute">
          There's one plan with everything in it. You pay for each place you take bookings for, not
          for each team member.
        </p>
        <div className="mt-8">
          <PricingPlan initialRegion={initialRegion} />
        </div>
      </section>
      <section className="border-t border-border bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_2fr]">
          <h2 className="font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
            Pricing questions
          </h2>
          <Faq items={PRICING_FAQ} />
        </div>
      </section>
    </>
  );
}
