'use client';

import { Card, CardBody, Page, PageHeader, QueryError } from '@udyamflow/ui';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import {
  BookingActions,
  BookingSummary,
  BookingSummarySkeleton,
  BookingWhen,
} from '@/components/bookings/booking-detail';
import { errorCode, errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

/** A booking on its own page, for links shared between staff and from notifications. */
export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const query = trpc.booking.get.useQuery(
    { id },
    { retry: (n, err) => errorCode(err) !== 'NOT_FOUND' && n < 2 },
  );
  const b = query.data;
  const notFound = errorCode(query.error) === 'NOT_FOUND';

  const back = (
    <Link
      href="/bookings"
      className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:text-ink hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Bookings
    </Link>
  );

  return (
    <Page width="narrow">
      <PageHeader
        back={back}
        title={b ? b.customerName : notFound ? 'Booking not found' : 'Booking'}
        description={b ? <BookingWhen b={b} /> : undefined}
      />
      {query.error ? (
        <QueryError
          title={notFound ? 'Booking not found' : "This booking didn't load"}
          message={
            notFound
              ? 'It may belong to another workspace, or the link is wrong.'
              : errorMessage(query.error)
          }
          onRetry={notFound ? undefined : () => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : b ? (
        <>
          <Card>
            <CardBody>
              <BookingSummary b={b} />
            </CardBody>
          </Card>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <BookingActions b={b} placement="page" />
          </div>
        </>
      ) : (
        <BookingSummarySkeleton />
      )}
    </Page>
  );
}
