'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { formatDate } from '@udyamflow/tokens';
import {
  Button,
  type Column,
  DataList,
  EmptyState,
  Field,
  Input,
  Page,
  PageHeader,
  QueryError,
  SkeletonList,
} from '@udyamflow/ui';
import { Search, UsersRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useActiveLocation } from '@/components/app-shell/location-context';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDebounced } from '@/lib/use-debounced';

type Row = inferRouterOutputs<AppRouter>['customer']['search']['items'][number];

const PAGE = 50;

export default function CustomersPage() {
  const router = useRouter();
  const { location } = useActiveLocation();
  const tz = location?.timezone ?? 'UTC';
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 300);
  const [page, setPage] = useState(0);

  const list = trpc.customer.search.useQuery(
    { query: search || undefined, limit: PAGE, offset: page * PAGE },
    // Keep the last results on screen while the next search loads.
    { placeholderData: (prev) => prev },
  );
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const stale = list.isPlaceholderData && list.isFetching;

  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (c) => <span className="block truncate font-medium text-ink">{c.name}</span>,
    },
    {
      key: 'contact',
      header: 'Contact',
      cell: (c) => (
        <span className="block min-w-0 text-ink-mute">
          {c.phone ? <span className="block truncate tabular-nums">{c.phone}</span> : null}
          {c.email ? <span className="block truncate">{c.email}</span> : null}
          {!c.phone && !c.email ? 'No contact details' : null}
        </span>
      ),
    },
    {
      key: 'last',
      header: 'Last booking',
      align: 'end',
      mobileLabel: true,
      cell: (c) =>
        c.lastBookingAt ? (
          formatDate(c.lastBookingAt, tz, { year: 'auto' })
        ) : (
          <span className="text-ink-mute">None yet</span>
        ),
    },
  ];

  const from = page * PAGE + 1;
  const to = Math.min(total, (page + 1) * PAGE);

  return (
    <Page>
      <PageHeader
        title="Customers"
        description="Everyone who has booked with you. Open someone to see their visits and notes."
      />

      <Field label="Search customers" className="mb-4 max-w-md">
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
              setPage(0);
            }}
            className="pl-9"
          />
        </div>
      </Field>

      {list.error && !list.data ? (
        <QueryError
          message={errorMessage(list.error)}
          retrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : !list.data ? (
        <SkeletonList rows={8} />
      ) : (
        <div aria-busy={stale} className={stale ? 'opacity-70 transition-opacity' : undefined}>
          <p aria-live="polite" className="mb-2 text-sm text-ink-mute">
            {total === 0
              ? ''
              : search
                ? `${total} ${total === 1 ? 'match' : 'matches'}`
                : `${total} ${total === 1 ? 'customer' : 'customers'}`}
          </p>
          <DataList
            rows={list.data.items}
            columns={columns}
            rowKey={(c) => c.id}
            rowLabel={(c) => c.name}
            onRowClick={(c) => router.push(`/customers/${c.id}`)}
            caption="Customers"
            empty={
              search ? (
                <EmptyState
                  icon={<Search />}
                  title="No one matches"
                  body="Try part of their name, or the last digits of their phone."
                  action={
                    <Button variant="outline" onClick={() => setQuery('')}>
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<UsersRound />}
                  title="No customers yet"
                  body="People appear here after their first booking."
                />
              )
            }
          />
          {pages > 1 ? (
            <nav
              aria-label="Customer pages"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-mute"
            >
              <span>
                {from}–{to} of {total}
              </span>
              <span className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={page >= pages - 1}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </span>
            </nav>
          ) : null}
        </div>
      )}
    </Page>
  );
}
