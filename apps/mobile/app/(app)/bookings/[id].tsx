import { useLocalSearchParams } from 'expo-router';
import { BookingDetail } from '@/components/booking-detail';

// Full-screen booking detail: phones, deep links, notifications, and the
// screen "New booking" lands on. On tablets the bookings list shows the same
// component in its right pane (see index.tsx).
export default function BookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BookingDetail id={id} />;
}
