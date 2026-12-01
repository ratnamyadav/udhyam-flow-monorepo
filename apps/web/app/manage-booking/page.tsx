import { Suspense } from 'react';
import { BookingManagement } from './ui';

// Customer "manage this booking" page, opened from the link in their
// confirmation email. The token in the URL is the only thing that allows
// changes, so the page is kept out of search engines and referrer headers.
export const metadata = {
  title: 'Manage booking | UdyamFlow',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};

export default function ManageBookingPage() {
  return (
    <Suspense
      fallback={<main className="max-w-xl mx-auto px-6 py-16 text-ink-mute">Loading…</main>}
    >
      <BookingManagement />
    </Suspense>
  );
}
