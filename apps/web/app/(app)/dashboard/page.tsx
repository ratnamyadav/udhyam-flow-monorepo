'use client';

import {
  BOOKING_STATUS_LABEL,
  formatDate,
  formatMoney,
  formatTime,
  formatZone,
  PROFESSIONS,
  type ProfessionId,
  zoneDiffers,
} from '@udyamflow/tokens';
import {
  Button,
  buttonVariants,
  DayGrid,
  type DayGridBlock,
  EmptyState,
  Input,
  Page,
  PageHeader,
  QueryError,
  Skeleton,
  useNow,
} from '@udyamflow/ui';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useActiveLocation } from '@/components/app-shell/location-context';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { BookingDrawer } from '@/components/bookings/booking-detail';
import {
  NewBookingButton,
  NewBookingDialog,
  type NewBookingPrefill,
} from '@/components/bookings/staff-booking';
import { GstTurnoverBanner } from '@/components/invoicing/gst-turnover';
import { owesPayment, paymentWords } from '@/lib/booking-status';
import { downloadCsv } from '@/lib/csv';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { addDaysYmd, noonOf, ymdInZone } from '@/lib/zoned-time';

type Money = Map<string, number>;
const add = (m: Money, currency: string | null, cents: number) =>
  m.set(currency ?? 'INR', (m.get(currency ?? 'INR') ?? 0) + cents);
const moneyWords = (m: Money) =>
  [...m.entries()]
    .filter(([, c]) => c > 0)
    .map(([cur, c]) => formatMoney(c, cur))
    .join(' and ');

export default function TodayPage() {
  const workspace = useWorkspace();
  const loc = useActiveLocation();
  const location = loc.location;
  const tz = location?.timezone ?? 'UTC';
  const now = useNow();
  const today = ymdInZone(now, tz);
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const isToday = day === today;

  const settings = trpc.tenant.getSettings.useQuery(undefined, { staleTime: 5 * 60_000 });
  const profession =
    PROFESSIONS[(settings.data?.profession as ProfessionId) ?? 'doctor'] ?? PROFESSIONS.doctor;
  const resources = trpc.resource.list.useQuery(undefined, { staleTime: 60_000 });
  const bookings = trpc.booking.listToday.useQuery(
    { date: day, locationId: location?.id },
    {
      enabled: !!location,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
      // Keep the old day on screen while the next one loads, but never
      // show another location's bookings under this one's columns.
      placeholderData: (prev) =>
        prev?.bookings.every((b) => b.locationId === location?.id) ? prev : undefined,
    },
  );

  const [openId, setOpenId] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<NewBookingPrefill | null>(null);

  const list = bookings.data?.bookings ?? [];
  const columns = useMemo(() => {
    const here = (resources.data ?? []).filter((r) => r.locationId === location?.id);
    const cols = here.map((r) => ({ id: r.id, name: r.name, detail: r.title ?? undefined }));
    // Bookings with someone who has since been removed still show.
    for (const b of list) {
      if (!cols.some((c) => c.id === b.resourceId))
        cols.push({ id: b.resourceId, name: 'Former team member', detail: undefined });
    }
    return cols;
  }, [resources.data, location?.id, list]);
  const nameOf = (id: string) => columns.find((c) => c.id === id)?.name ?? '';

  const blocks: DayGridBlock[] = list.map((b) => ({
    id: b.id,
    columnId: b.resourceId,
    start: b.slotStart,
    end: b.slotEnd,
    title: b.customerName,
    detail: b.serviceName ?? undefined,
    status: b.status,
    flag: owesPayment(b) ? 'Payment due' : undefined,
  }));

  const summary = useMemo(() => {
    const collected: Money = new Map();
    const due: Money = new Map();
    let upcoming = 0;
    for (const b of list) {
      if (['paid', 'partially_refunded', 'refunded'].includes(b.paymentStatus) && b.amountCents)
        add(collected, b.currency, b.amountCents - b.refundedCents);
      if (owesPayment(b) && b.amountCents) add(due, b.currency, b.amountCents);
      if ((b.status === 'confirmed' || b.status === 'pending_payment') && b.slotStart > now)
        upcoming += 1;
    }
    return { count: list.length, upcoming, collected: moneyWords(collected), due: moneyWords(due) };
  }, [list, now]);

  function exportDay() {
    downloadCsv(`bookings-${day}.csv`, [
      ['Time', 'Customer', 'Phone', 'Email', 'Service', 'With', 'Status', 'Payment', 'Amount'],
      ...list.map((b) => [
        formatTime(b.slotStart, tz),
        b.customerName,
        b.customerPhone ?? '',
        b.customerEmail ?? '',
        b.serviceName ?? '',
        nameOf(b.resourceId),
        BOOKING_STATUS_LABEL[b.status] ?? b.status,
        paymentWords(b),
        b.amountCents ? formatMoney(b.amountCents, b.currency ?? 'INR') : '',
      ]),
    ]);
  }

  const dateLabel = formatDate(noonOf(day), 'UTC');
  const heading = isToday
    ? 'Today'
    : day === addDaysYmd(today, 1)
      ? 'Tomorrow'
      : day === addDaysYmd(today, -1)
        ? 'Yesterday'
        : dateLabel;
  const noLocations = !loc.isLoading && !loc.error && loc.locations.length === 0;
  const noTeam = !!location && !resources.isLoading && !resources.error && columns.length === 0;

  return (
    <Page width="wide">
      <GstTurnoverBanner />
      <PageHeader
        className="mb-5 sm:mb-6"
        title={heading}
        description={
          <>
            {heading === dateLabel ? '' : `${dateLabel}, `}
            {location ? location.name : loc.isLoading ? '' : 'No location yet'}
            {location && zoneDiffers(tz) ? ` (${formatZone(tz, noonOf(day))})` : ''}
          </>
        }
        actions={
          <>
            <a
              href={`/book/${workspace.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'ghost' })}
            >
              <ExternalLink aria-hidden />
              Booking page
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <NewBookingButton
              prefill={{ locationId: location?.id, date: day }}
              onCreated={(id) => setOpenId(id)}
              disabled={!location}
            />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Choose day" className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous day"
            onClick={() => setPicked(addDaysYmd(day, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button variant="outline" disabled={isToday} onClick={() => setPicked(null)}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next day"
            onClick={() => setPicked(addDaysYmd(day, 1))}
          >
            <ChevronRight />
          </Button>
          <Input
            type="date"
            aria-label="Go to date"
            value={day}
            onChange={(e) =>
              e.target.value && setPicked(e.target.value === today ? null : e.target.value)
            }
            className="w-[11.5rem]"
          />
        </nav>
        {bookings.data ? (
          <DaySummary
            isToday={isToday}
            isPast={day < today}
            {...summary}
            noun={profession.bookingNoun}
          />
        ) : null}
      </div>

      {loc.error ? (
        <QueryError message={errorMessage(loc.error)} onRetry={loc.refetch} />
      ) : noLocations ? (
        <EmptyState
          icon={<CalendarPlus />}
          title="Add your first location"
          body="Your day view shows the bookings at a location, one column per team member."
          action={
            <Link href="/settings/locations" className={buttonVariants()}>
              Add a location
            </Link>
          }
        />
      ) : noTeam ? (
        <EmptyState
          icon={<UsersRound />}
          title={`Add your first ${profession.resourceLabel.toLowerCase()}`}
          body={`Each ${profession.resourceLabel.toLowerCase()} at ${location?.name ?? 'this location'} gets a column here, with their working hours.`}
          action={
            <Link href="/settings/resources" className={buttonVariants()}>
              Add a team member
            </Link>
          }
        />
      ) : bookings.error || resources.error ? (
        <QueryError
          message={errorMessage(bookings.error ?? resources.error)}
          retrying={bookings.isFetching}
          onRetry={() => {
            void bookings.refetch();
            void resources.refetch();
          }}
        />
      ) : !bookings.data || resources.isLoading ? (
        <div role="status" aria-label="Loading the day" className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-[480px] w-full rounded-[var(--radius-container)]" />
        </div>
      ) : (
        <>
          <DayGrid
            label={`Schedule for ${dateLabel}`}
            columns={columns}
            blocks={blocks}
            timeZone={tz}
            now={isToday ? now : null}
            onBlockSelect={(b) => setOpenId(b.id)}
            onEmptySelect={(columnId, minutes) =>
              setPrefill({ locationId: location?.id, resourceId: columnId, date: day, minutes })
            }
            className={bookings.isFetching && bookings.isPlaceholderData ? 'opacity-70' : undefined}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-mute">
            <p>
              {list.length === 0
                ? 'Nothing booked on this day yet. Click a free time to add a booking.'
                : 'Click a booking to see it, or a free time to add one.'}
            </p>
            {list.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={exportDay}>
                <Download aria-hidden />
                Export this day
              </Button>
            ) : null}
          </div>
        </>
      )}

      <BookingDrawer bookingId={openId} onClose={() => setOpenId(null)} />
      <NewBookingDialog
        open={!!prefill}
        prefill={prefill ?? undefined}
        onClose={() => setPrefill(null)}
        onCreated={(id) => setOpenId(id)}
      />
    </Page>
  );
}

function DaySummary({
  isToday,
  isPast,
  count,
  upcoming,
  collected,
  due,
  noun,
}: {
  isToday: boolean;
  isPast: boolean;
  count: number;
  upcoming: number;
  collected: string;
  due: string;
  noun: string;
}) {
  const n = noun.toLowerCase();
  const booked =
    count === 0
      ? 'Nothing booked yet.'
      : `${count} ${count === 1 ? n : `${n}s`} booked${
          isToday ? (upcoming ? `, ${upcoming} still to come.` : ', none left to come.') : '.'
        }`;
  const money = [
    collected && `${collected} collected`,
    due && `${due} ${isPast || isToday ? 'still due' : 'to collect'}`,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <p aria-live="polite" className="text-sm text-ink-mute sm:text-base">
      <span className="text-ink">{booked}</span>
      {money ? ` ${money.charAt(0).toUpperCase()}${money.slice(1)}.` : ''}
    </p>
  );
}
