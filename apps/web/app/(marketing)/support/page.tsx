import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_CONTACT_EMAIL, LegalPage } from '@/components/marketing/legal-page';

export const metadata: Metadata = {
  title: 'Support — UdyamFlow',
  description: 'Get help with UdyamFlow: contact us, common questions, and account deletion.',
};

// Support URL for the App Store and Google Play listings: it has to show a
// way to reach us, so the contact block is first.
export default function SupportPage() {
  return (
    <LegalPage
      title="Support"
      updated="25 November 2026"
      intro={
        <>
          <p>
            Write to{' '}
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="underline underline-offset-2">
              {LEGAL_CONTACT_EMAIL}
            </a>{' '}
            and a person will reply within one working day (Monday–Saturday, 10:00–19:00 IST).
            Include your workspace link or booking reference so we can find it quickly.
          </p>
          <p>
            Booked an appointment with a business? Contact the business first for changes or
            refunds; their details are on your confirmation email and booking page.
          </p>
        </>
      }
      sections={[
        {
          heading: 'For businesses',
          body: (
            <ul>
              <li>
                <strong>Setting up:</strong> create your workspace on{' '}
                <Link href="/sign-up">udyamflow.com</Link>, then sign in to the app with the same
                email.
              </li>
              <li>
                <strong>Signing in:</strong> there are no passwords. Enter your email and we send a
                6-digit code; it expires after 10 minutes. Check spam if it doesn’t arrive.
              </li>
              <li>
                <strong>Booking alerts:</strong> allow notifications when the app asks, or turn them
                on later in your phone’s settings.
              </li>
              <li>
                <strong>Walk-ins and phone bookings:</strong> tap <em>New booking</em> on the
                Dashboard. Mark cash or UPI payments taken at the desk from the booking.
              </li>
              <li>
                <strong>Payments and payouts:</strong> connect Cashfree or Stripe under Settings →
                Payments on the web.
              </li>
            </ul>
          ),
        },
        {
          heading: 'For customers',
          body: (
            <ul>
              <li>
                <strong>Rescheduling or cancelling:</strong> reply to the WhatsApp reminder, or
                contact the business directly.
              </li>
              <li>
                <strong>Refunds:</strong> see our{' '}
                <Link href="/legal/cancellation">cancellation &amp; refund policy</Link>.
              </li>
            </ul>
          ),
        },
        {
          heading: 'Your data',
          body: (
            <ul>
              <li>
                <Link href="/legal/privacy">Privacy policy</Link> ·{' '}
                <Link href="/legal/terms">Terms of service</Link>
              </li>
              <li>
                <Link href="/legal/delete-account">Delete your account</Link>: in the app under
                Settings → Delete account, or on the web.
              </li>
            </ul>
          ),
        },
      ]}
    />
  );
}
