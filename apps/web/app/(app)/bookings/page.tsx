'use client';

import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import {
  BOOKING_STATUS_LABEL,
  formatDate,
  formatDuration,
  formatMoney,
  formatTime,
} from '@udyamflow/tokens';
import {
  Badge,
  Button,
  type Column,
  DataList,
  EmptyState,
  Field,
  Input,
  Page,
  PageHeader,
  QueryError,
  Select,
  SkeletonList,
  StatusBadge,
  Tabs,
  useNow,
  useToast,
} from '@udyamflow/ui';
import { CalendarSearch, Download, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useActiveLocation } from '@/components/app-shell/location-context';
import { BookingDrawer } from '@/components/bookings/booking-detail';
import { NewBookingButton } from '@/components/bookings/staff-booking';
import { durationMin, PAYMENT_TONE, paymentWords } from '@/lib/booking-status';
import { downloadCsv } from '@/lib/csv';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDebounced } from '@/lib/use-debounced';

type Row = inferRouterOutputs<AppRouter>['booking']['list'][number];
// The list input is optional on the server (tRPC types it `void | …`); the
// page always sends one.
// biome-ignore lint/suspicious/noConfusingVoidType: stripping tRPC's optional-input void
type ListInput = Exclude<inferRouterInputs<AppRouter>['booking']['list'], void | undefined>;

const PAGE = 50;

const TABS = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'due', label: 'Needs payment' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
] as const;
type Tab = (typeof TABS)[number]['value'];
const isTab = (v: string | null): v is Tab => TABS.some((t) => t.value === v);

const EMPTY: Record<Tab, { title: string; body: string }> = {
  upcoming: { title: 'Nothing coming up', body: 'New bookings from your booking page show here.' },
  past: { title: 'No past bookings yet', body: 'Finished, completed and missed visits show here.' },
  due: { title: 'Nothing to collect', body: 'Every priced booking is paid or covered.' },
  cancelled: {
    title: 'No cancellations',
    body: 'Cancelled bookings and holds that ran out show here.',
  },
  all: { title: 'No bookings yet', body: 'Share your booking page, or add one yourself.' },
};

/** The `booking.list` filter for a tab. `nowIso` is rounded to the minute so the key is stable. */
function filterFor(tab: Tab, nowIso: string): Partial<ListInput> {
  switch (tab) {
    case 'upcoming':
      return { from: nowIso, order: 'asc', statuses: ['pending_payment', 'confirmed'] };
    case 'past':
      return { to: nowIso, order: 'desc', statuses: ['confirmed', 'completed', 'no_show'] };
    case 'due':
      return {
        order: 'desc',
        priced: true,
        paymentStatuses: ['unpaid', 'failed'],
        statuses: ['confirmed', 'completed', 'no_show'],
      };
    case 'cancelled':
      return { order: 'desc', statuses: ['cancelled', 'expired'] };
    default:
      return { order: 'desc' };
  }
}

export default function BookingsPage() {
  const params = useSearchParams();
  const initialTab = params.get('tab');
  const [tab, setTabState] = useState<Tab>(isTab(initialTab) ? initialTab : 'upcoming');
  const setTab = (t: Tab) => {
    setTabState(t);
    setPages(1);
    const url = new URL(window.location.href);
    if (t === 'upcoming') url.searchParams.delete('tab');
    else url.searchParams.set('tab', t);
    window.history.replaceState(null, '', url);
  };

  const shell = useActiveLocation();
  // `undefined` follows the location picked in the sidebar.
  const [locationChoice, setLocationChoice] = useState<string | undefined>(undefined);
  const locationId = locationChoice ?? shell.filterId ?? 'all';
  const [resourceId, setResourceId] = useState('all');
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 300);
  const [pages, setPages] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const toast = useToast();
  const utils = trpc.useUtils();

  const now = useNow(60_000);
  const nowIso = useMemo(() => {
    const d = new Date(now);
    d.setSeconds(0, 0);
    return d.toISOString();
  }, [now]);

  const resources = trpc.resource.list.useQuery(undefined, { staleTime: 60_000 });
  const teamHere = (resources.data ?? []).filter(
    (r) => locationId === 'all' || r.locationId === locationId,
  );
  const multiLocation = shell.locations.length > 1;

  const base: ListInput = {
    ...filterFor(tab, nowIso),
    locationId: locationId === 'all' ? undefined : locationId,
    resourceId: resourceId === 'all' ? undefined : resourceId,
    search: search || undefined,
    limit: PAGE,
    offset: 0,
    order: filterFor(tab, nowIso).order ?? 'desc',
  };

  const queries = trpc.useQueries((t) =>
    Array.from({ length: pages }, (_, i) =>
      t.booking.list({ ...base, offset: i * PAGE }, { placeholderData: (prev) => prev }),
    ),
  );
  const first = queries[0]!;
  const rows = queries.flatMap((q) => q.data ?? []);
  const last = queries[queries.length - 1]!;
  const hasMore = (last.data?.length ?? 0) === PAGE;
  const stale = first.isPlaceholderData && first.isFetching;

  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    setExporting(true);
    try {
      const all: Row[] = [];
      for (let offset = 0; offset < 10_000; offset += 200) {
        const chunk = await utils.booking.list.fetch({ ...base, limit: 200, offset });
        all.push(...chunk);
        if (chunk.length < 200) break;
      }
      downloadCsv(`bookings-${tab}-${nowIso.slice(0, 10)}.csv`, [
        [
          'Date',
          'Time',
          'Time zone',
          'Customer',
          'Phone',
          'Email',
          'Service',
          'Minutes',
          'With',
          'Location',
          'Status',
          'Payment',
          'Amount',
          'Refunded',
        ],
        ...all.map((b) => [
          formatDate(b.slotStart, b.timezone, { year: 'always' }),
          formatTime(b.slotStart, b.timezone),
          b.timezone,
          b.customerName,
          b.customerPhone ?? '',
          b.customerEmail ?? '',
          b.serviceName ?? '',
          String(durationMin(b)),
          b.resourceName,
          b.locationName,
          BOOKING_STATUS_LABEL[b.status] ?? b.status,
          paymentWords(b),
          b.amountCents ? formatMoney(b.amountCents, b.currency ?? 'INR') : '',
          b.refundedCents ? formatMoney(b.refundedCents, b.currency ?? 'INR') : '',
        ]),
      ]);
      toast.success(`Exported ${all.length} ${all.length === 1 ? 'booking' : 'bookings'}`);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't export the bookings. Try again."));
    } finally {
      setExporting(false);
    }
  }

  const columns: Column<Row>[] = [
    {
      key: 'when',
      header: 'When',
      width: '11rem',
      cell: (b) => (
        <span className="block">
          <span className="block font-medium tabular-nums text-ink">
            {formatTime(b.slotStart, b.timezone)}
          </span>
          <span className="block text-sm text-ink-mute">
            {formatDate(b.slotStart, b.timezone, { weekday: true })}
          </span>
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      cell: (b) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium text-ink">{b.customerName}</span>
          <span className="block truncate text-sm text-ink-mute">
            {b.customerPhone ?? b.customerEmail ?? ''}
          </span>
        </span>
      ),
    },
    {
      key: 'service',
      header: 'Service',
      cell: (b) => (
        <span className="block min-w-0">
          <span className="block truncate text-ink">{b.serviceName ?? 'Appointment'}</span>
          <span className="block text-sm text-ink-mute">
            {formatDuration(durationMin(b))}
            {multiLocation ? `, ${b.locationName}` : ''}
          </span>
        </span>
      ),
    },
    { key: 'with', header: 'With', hideOnMobile: true, cell: (b) => b.resourceName },
    {
      key: 'status',
      header: 'Status',
      cell: (b) => {
        const pay = paymentWords(b);
        return (
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={b.status} />
            {pay && b.status !== 'cancelled' && b.status !== 'expired' ? (
              <Badge tone={PAYMENT_TONE[b.paymentStatus] ?? 'neutral'}>{pay}</Badge>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'end',
      hideOnMobile: true,
      cell: (b) =>
        b.amountCents ? (
          <span className="tabular-nums">{formatMoney(b.amountCents, b.currency ?? 'INR')}</span>
        ) : (
          <span className="text-ink-mute">Free</span>
        ),
    },
  ];

  const filtered = !!search || resourceId !== 'all';

  return (
    <Page width="wide">
      <PageHeader
        title="Bookings"
        description="Every booking, coming up and past. Open one to take payment, reschedule or cancel."
        actions={
          <>
            <Button
              variant="outline"
              onClick={exportCsv}
              pending={exporting}
              disabled={!rows.length}
            >
              <Download aria-hidden />
              Export CSV
            </Button>
            <NewBookingButton
              prefill={{ locationId: locationId === 'all' ? undefined : locationId }}
              onCreated={(id) => setOpenId(id)}
            />
          </>
        }
      />

      <Tabs
        label="Show bookings"
        options={[...TABS]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Search" className="sm:col-span-2 lg:col-span-1">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft"
            />
            <Input
              type="search"
              placeholder="Name, phone or email"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPages(1);
              }}
              className="pl-9"
            />
          </div>
        </Field>
        {multiLocation ? (
          <Field label="Location">
            <Select
              value={locationId}
              onChange={(e) => {
                setLocationChoice(e.target.value);
                setResourceId('all');
                setPages(1);
              }}
            >
              <option value="all">All locations</option>
              {shell.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="With">
          <Select
            value={resourceId}
            onChange={(e) => {
              setResourceId(e.target.value);
              setPages(1);
            }}
          >
            <option value="all">Anyone</option>
            {teamHere.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {first.error && !first.data ? (
        <QueryError
          message={errorMessage(first.error)}
          retrying={first.isFetching}
          onRetry={() => void first.refetch()}
        />
      ) : !first.data ? (
        <SkeletonList rows={6} />
      ) : (
        <div aria-busy={stale} className={stale ? 'opacity-70 transition-opacity' : undefined}>
          <DataList
            rows={rows}
            columns={columns}
            rowKey={(b) => b.id}
            rowLabel={(b) =>
              `${b.customerName}, ${formatDate(b.slotStart, b.timezone)} at ${formatTime(b.slotStart, b.timezone)}`
            }
            onRowClick={(b) => setOpenId(b.id)}
            caption="Bookings"
            empty={
              <EmptyState
                icon={<CalendarSearch />}
                title={filtered ? 'No bookings match' : EMPTY[tab].title}
                body={
                  filtered ? 'Try another name or number, or clear the filters.' : EMPTY[tab].body
                }
                action={
                  filtered ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setQuery('');
                        setResourceId('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {last.error ? (
            <div className="mt-4">
              <QueryError message={errorMessage(last.error)} onRetry={() => void last.refetch()} />
            </div>
          ) : hasMore ? (
            <div className="mt-4 flex justify-center">
              <Button
                variant="outline"
                pending={last.isFetching && !last.data}
                onClick={() => setPages((p) => p + 1)}
              >
                Show more
              </Button>
            </div>
          ) : rows.length > PAGE ? (
            <p className="mt-4 text-center text-sm text-ink-mute">That's all {rows.length}.</p>
          ) : null}
        </div>
      )}

      <BookingDrawer bookingId={openId} onClose={() => setOpenId(null)} />
    </Page>
  );
}
