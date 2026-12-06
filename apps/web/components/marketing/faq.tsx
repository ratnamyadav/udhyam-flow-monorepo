import { ChevronDown } from 'lucide-react';

export type FaqItem = { q: string; a: string };

/** Questions as native disclosure widgets: keyboard and screen-reader ready. */
export function Faq({ items, className }: { items: FaqItem[]; className?: string }) {
  return (
    <div className={className}>
      {items.map((item) => (
        <details key={item.q} className="group border-b border-border first:border-t">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {item.q}
            <ChevronDown
              aria-hidden
              className="size-5 shrink-0 text-ink-soft transition-transform group-open:rotate-180"
            />
          </summary>
          <p className="max-w-[68ch] pb-5 text-base text-ink-mute">{item.a}</p>
        </details>
      ))}
    </div>
  );
}

/** schema.org FAQPage for the same questions, for search results. */
export function FaqJsonLd({ items }: { items: FaqItem[] }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.q,
      acceptedAnswer: { '@type': 'Answer', text: i.a },
    })),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

export const PRICING_FAQ: FaqItem[] = [
  {
    q: 'Do I need a card to start?',
    a: 'No. Your workspace is free for 6 months from the day you create it. You add a way to pay in billing settings when you want to keep going.',
  },
  {
    q: 'What counts as a location?',
    a: 'A place you take bookings for: a clinic, a salon, a set of courts, or an online practice. Each location has its own timezone, currency, team and working hours.',
  },
  {
    q: 'How do I pay after the free period?',
    a: 'Locations billed in rupees pay ₹299 a month by UPI Autopay or eNACH. Locations billed in dollars pay $10 a month by card.',
  },
  {
    q: 'What happens if a payment is missed?',
    a: "There's a 3-day grace period for late renewals. After that, that location's booking page stops taking new bookings until it's paid. Your other locations keep working.",
  },
  {
    q: 'Is anything limited during the free months?',
    a: 'No. Every feature works from the first day: unlimited bookings and team members, all six templates, payments, reminders and invoices.',
  },
  {
    q: 'Can I stop at any time?',
    a: "Yes. There's no contract. You can export your invoices as a GST CSV or a TallyPrime file whenever you like.",
  },
];

export const LANDING_FAQ: FaqItem[] = [
  {
    q: 'Do I need a card to start?',
    a: 'No. Your workspace is free for 6 months from the day you create it. After that each location is ₹299 a month in India or $10 a month elsewhere.',
  },
  {
    q: 'How do customers pay?',
    a: 'Online by UPI or card through Cashfree, or by card through Stripe, once you connect one in payment settings. You can also record cash, UPI or card payments taken at the desk.',
  },
  {
    q: 'Can customers change or cancel a booking themselves?',
    a: 'Yes. The confirmation email has a link to change the time or cancel before the appointment. Paid bookings are cancelled by you, so the refund goes back the way the customer paid.',
  },
  {
    q: 'Do reminders go out on WhatsApp?',
    a: 'Yes, once you switch WhatsApp or SMS on in notification settings. Customers get a confirmation and a reminder about a day before, and can reply Confirm, Cancel or Reschedule.',
  },
  {
    q: 'Can I issue GST invoices?',
    a: 'Yes. Use the built-in GST invoices, or connect Zoho Books, FreshBooks or Stripe Invoicing. Export a GST CSV or a TallyPrime file for your accountant.',
  },
  {
    q: 'Is there a phone app?',
    a: 'Yes, for Android and iPhone. See the day, add walk-ins and phone bookings, record desk payments and get an alert for every new booking.',
  },
  {
    q: 'I have more than one branch. Does that work?',
    a: 'Yes. Add every location to one workspace. Each has its own timezone, currency, team and hours, and you pay per location.',
  },
];
