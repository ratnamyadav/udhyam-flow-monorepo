import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_CONTACT_EMAIL, LegalPage } from '@/components/marketing/legal-page';

export const metadata: Metadata = {
  title: 'Support',
  description:
    'Get help with UdyamFlow: how to reach us, answers for businesses and their customers, and how to delete your account.',
  alternates: { canonical: '/support' },
};

// Support URL for the App Store and Google Play listings: it has to show a
// way to reach us, so the contact block is first.
export default function SupportPage() {
  return (
    <LegalPage
      title="Support"
      updated="6 December 2026"
      intro={
        <>
          <p>
            Write to <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> and a
            person will reply within one working day (Monday to Saturday, 10 am to 7 pm India time).
            Include your booking link or booking reference so we can find it quickly.
          </p>
          <p>
            Booked an appointment with a business? For changes or refunds, start with the business:
            their details are in your confirmation email and on their booking page.
          </p>
        </>
      }
      sections={[
        {
          heading: 'For businesses',
          body: (
            <ul>
              <li>
                <strong>Setting up:</strong> <Link href="/sign-up">create your workspace</Link> on
                the website, then sign in to the phone app with the same email.
              </li>
              <li>
                <strong>Signing in:</strong> there are no passwords. Enter your email and we send a
                6-digit code that works for 10 minutes. If it doesn’t arrive, check spam, then send
                a new one.
              </li>
              <li>
                <strong>Booking alerts:</strong> allow notifications when the app asks, or turn them
                on later in your phone’s settings.
              </li>
              <li>
                <strong>Walk-ins and phone bookings:</strong> tap <em>New booking</em> on the
                dashboard. Record cash, UPI or card payments taken at the desk from the booking.
              </li>
              <li>
                <strong>Online payments and payouts:</strong> connect Cashfree or Stripe in payment
                settings on the website.
              </li>
            </ul>
          ),
        },
        {
          heading: 'For customers',
          body: (
            <ul>
              <li>
                <strong>Changing the time or cancelling:</strong> open the{' '}
                <em>Manage this booking</em> link in your confirmation email. It works until the
                appointment starts.
              </li>
              <li>
                <strong>Paid bookings:</strong> these can’t be cancelled from the link, because the
                money has to go back to you. Ask the business to cancel it and refund you.
              </li>
              <li>
                <strong>WhatsApp reminders:</strong> if you got one, its Cancel and Reschedule
                replies tell the business too.
              </li>
              <li>
                <strong>Refunds:</strong> see our{' '}
                <Link href="/legal/cancellation">cancellation and refund policy</Link>.
              </li>
            </ul>
          ),
        },
        {
          heading: 'Your data',
          body: (
            <ul>
              <li>
                Read the <Link href="/legal/privacy">privacy policy</Link> and the{' '}
                <Link href="/legal/terms">terms of service</Link>.
              </li>
              <li>
                <Link href="/legal/delete-account">Delete your account</Link> in the app under
                Settings, or on the website.
              </li>
            </ul>
          ),
        },
      ]}
    />
  );
}
