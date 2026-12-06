'use client';

import {
  buttonVariants,
  Card,
  CardBody,
  CardHeader,
  type Column,
  CopyField,
  DataList,
  EmptyState,
  Page,
  QueryError,
  Section,
  Skeleton,
  SkeletonList,
} from '@udyamflow/ui';
import { ExternalLink, Megaphone } from 'lucide-react';
import type { ReactNode } from 'react';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

// Booking channels: the same public booking page, shared with a `?source=`
// tag per channel so bookings can be attributed (Google Business Profile,
// Instagram bio, WhatsApp Business). The table counts bookings created in the
// last 30 days by source; untagged links show as "Direct".

const CHANNEL_LABELS: Record<string, string> = {
  google: 'Google Business Profile',
  instagram: 'Instagram bio',
  whatsapp: 'WhatsApp',
};

type SourceRow = { source: string | null; total: number; cancelled: number };

const sourceColumns: Column<SourceRow>[] = [
  {
    key: 'source',
    header: 'Where they came from',
    width: '2fr',
    cell: (r) =>
      r.source ? (CHANNEL_LABELS[r.source] ?? r.source) : 'Your booking link, shared directly',
  },
  {
    key: 'total',
    header: 'Bookings',
    align: 'end',
    mobileLabel: true,
    cell: (r) => <span className="tabular-nums text-ink">{r.total}</span>,
  },
  {
    key: 'cancelled',
    header: 'Cancelled',
    align: 'end',
    mobileLabel: true,
    cell: (r) => <span className="tabular-nums">{r.cancelled}</span>,
  },
];

export default function ChannelsSettingsPage() {
  const overview = trpc.channels.overview.useQuery();
  const data = overview.data;

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/channels"
        description="Share your booking link wherever people find you. Each link below is marked with its channel, so you can see which one brings in bookings."
        actions={
          data ? (
            <a
              href={data.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline' })}
            >
              <ExternalLink aria-hidden />
              Open booking page
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : undefined
        }
      />

      {overview.error ? (
        <QueryError
          message={errorMessage(overview.error)}
          retrying={overview.isFetching}
          onRetry={() => void overview.refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-8">
            <Section
              id="links"
              title="Your booking links"
              description="Copy the one for each place you share it."
            >
              <Card>
                <CardBody className="space-y-5">
                  {!data ? (
                    <div role="status" aria-label="Loading" className="space-y-5">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="space-y-2">
                          <Skeleton className="h-4 w-40" />
                          <Skeleton className="h-11 w-full" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      <LinkRow
                        label="Booking link"
                        hint="For anywhere else: your website, visiting cards, messages."
                        url={data.bookingUrl}
                      />
                      {data.links.map((l) => (
                        <LinkRow
                          key={l.source}
                          label={CHANNEL_LABELS[l.source] ?? l.source}
                          url={l.url}
                        />
                      ))}
                    </>
                  )}
                </CardBody>
              </Card>
            </Section>

            <Section
              id="sources"
              title="Bookings by channel"
              description="Bookings made in the last 30 days."
            >
              <Card>
                {!data ? (
                  <SkeletonList rows={3} />
                ) : (
                  <DataList
                    rows={data.bySource}
                    columns={sourceColumns}
                    rowKey={(r) => r.source ?? 'direct'}
                    caption="Bookings by channel"
                    empty={
                      <EmptyState
                        icon={<Megaphone />}
                        title="No bookings in the last 30 days"
                        body="Copy a link above into your Google profile, Instagram bio or WhatsApp Business. Bookings from each one show up here."
                      />
                    }
                  />
                )}
              </Card>
            </Section>
          </div>

          <Section id="how-to" title="Where to paste them">
            <Card>
              <CardHeader title="Google Business Profile" />
              <CardBody>
                <Steps>
                  <li>Open your profile on Google Search or Maps and choose Edit profile.</li>
                  <li>Go to Contact, then Appointment links.</li>
                  <li>Paste the Google Business Profile link and save.</li>
                  <li>A “Book online” button appears on your profile once Google reviews it.</li>
                </Steps>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Instagram bio" />
              <CardBody>
                <Steps>
                  <li>Choose Edit profile, then Links, then Add external link.</li>
                  <li>Paste the Instagram link and give it a title like “Book now”.</li>
                </Steps>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="WhatsApp Business" />
              <CardBody>
                <Steps>
                  <li>
                    Open Business tools, then Catalog, and add an item such as “Book an
                    appointment”.
                  </li>
                  <li>Paste the WhatsApp link as the item link, or use it in your greeting.</li>
                </Steps>
              </CardBody>
            </Card>
          </Section>
        </div>
      )}
    </Page>
  );
}

function LinkRow({ label, hint, url }: { label: string; hint?: string; url: string }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="text-sm font-medium text-ink">{label}</p>
      {hint ? <p className="text-sm text-ink-mute">{hint}</p> : null}
      <CopyField value={url} label={`${label}: link`} className="min-h-11" />
    </div>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-mute">
      {children}
    </ol>
  );
}
