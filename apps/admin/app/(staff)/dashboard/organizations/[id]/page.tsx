import { formatLakh } from '@udyamflow/api/gst';
import {
  Badge,
  buttonVariants,
  Card,
  CardHeader,
  CopyField,
  DataList,
  EmptyState,
  Page,
  PageHeader,
} from '@udyamflow/ui';
import { ChevronLeft, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BILLING_LABEL } from '@/lib/billing';
import { count, day, memberRole, professionName } from '@/lib/format';
import { organizationDetail } from '@/lib/queries';
import { requireStaff } from '@/lib/staff';
import { bookingLink } from '@/lib/urls';
import { type LinkColumn, LinkList } from '../../../link-list';
import { Facts } from '../../../ui';

export const metadata: Metadata = { title: 'Organization' };

type Detail = NonNullable<Awaited<ReturnType<typeof organizationDetail>>>;
type Location = Detail['locations'][number];

const INVOICE_PROVIDER: Record<string, string> = {
  none: 'Not issuing invoices',
  udyamflow: 'UdyamFlow invoices',
  stripe: 'Stripe Invoicing',
  freshbooks: 'FreshBooks',
  zoho_books: 'Zoho Books',
};

const TEAM_COLUMNS: LinkColumn[] = [
  { key: 'name', header: 'Person', width: 'minmax(0,1.6fr)' },
  { key: 'role', header: 'Role', width: '8rem' },
  { key: 'joined', header: 'Joined', width: '8rem', mobileLabel: true },
];

export default async function OrganizationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const org = await organizationDetail(id);
  if (!org) notFound();

  const link = bookingLink(org.slug);
  const active = org.locations.filter((l) => !l.archivedAt);
  const trialOver = org.trialUntil.getTime() <= Date.now();

  return (
    <Page>
      <PageHeader
        back={
          <Link
            href="/dashboard/organizations"
            className="inline-flex items-center gap-1 hover:text-ink"
          >
            <ChevronLeft aria-hidden className="size-4" />
            All organizations
          </Link>
        }
        title={org.name}
        description={`${professionName(org.profession)}, signed up ${day(org.createdAt)}.`}
        actions={
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline' })}
          >
            <ExternalLink aria-hidden />
            Open booking page
          </a>
        }
      />

      <div className="space-y-6">
        <Card>
          <CardHeader title="At a glance" />
          <Facts
            items={[
              {
                label: 'Booking link',
                value: <CopyField value={link} label="Booking link" className="max-w-xl" />,
              },
              {
                label: 'Free trial',
                value: `${trialOver ? 'Ended' : 'Ends'} ${day(org.trialUntil)}`,
              },
              {
                label: 'Bookings',
                value: `${count(org.bookings30d, 'booking')} made in the last 30 days`,
              },
              { label: 'Customers', value: count(org.customers, 'customer') },
              ...(org.onboardingStep == null
                ? [{ label: 'Setup', value: "Hasn't finished signing up" }]
                : []),
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="Team" description={count(org.members.length, 'person', 'people')} />
          <LinkList
            caption="Team"
            columns={TEAM_COLUMNS}
            empty={<EmptyState title="No team members" body="This organization has no members." />}
            rows={org.members.map((m) => ({
              key: m.userId,
              href: `/dashboard/users/${m.userId}`,
              label: `Open ${m.name}`,
              cells: {
                name: (
                  <>
                    <span className="block truncate text-ink">{m.name}</span>
                    <span className="block truncate text-xs font-normal text-ink-soft">
                      {m.email}
                    </span>
                  </>
                ),
                role: (
                  <Badge tone={m.role === 'owner' ? 'brand' : 'neutral'}>
                    {memberRole(m.role)}
                  </Badge>
                ),
                joined: day(m.joinedAt),
              },
            }))}
          />
        </Card>

        <Card>
          <CardHeader
            title="Locations and billing"
            description={`${count(active.length, 'active location')}. Each location is billed on its own.`}
          />
          <DataList<Location>
            caption="Locations"
            rows={org.locations}
            rowKey={(l) => l.id}
            empty={
              <EmptyState title="No locations" body="This organization hasn't added a location." />
            }
            columns={[
              {
                key: 'name',
                header: 'Location',
                width: 'minmax(0,1.4fr)',
                cell: (l) => <span className="block truncate">{l.name}</span>,
              },
              {
                key: 'status',
                header: 'Billing',
                width: '10rem',
                cell: (l) =>
                  l.archivedAt ? (
                    <Badge>Archived</Badge>
                  ) : (
                    <Badge tone={BILLING_LABEL[l.billing.state].tone} dot>
                      {BILLING_LABEL[l.billing.state].label}
                    </Badge>
                  ),
              },
              {
                key: 'detail',
                header: 'Detail',
                width: 'minmax(0,1.6fr)',
                cell: (l) => billingDetail(l),
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="Payments, invoices and GST" />
          <Facts
            items={[
              { label: 'Online payments', value: paymentSetup(org) },
              {
                label: 'Invoices',
                value: invoiceSetup(org),
              },
              {
                label: 'GST',
                value: org.gstRegistered ? (
                  <>
                    Registered, GSTIN{' '}
                    <span className="tabular-nums">{org.gstin ?? 'not entered'}</span>
                  </>
                ) : (
                  'Not registered'
                ),
              },
              {
                label: 'GST limit',
                value: (
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span>
                      {org.gstTurnoverLimitCents
                        ? `Own limit of ${formatLakh(org.gstTurnoverLimitCents)}`
                        : 'Uses the default'}
                    </span>
                    <Link
                      href={`/gst?q=${encodeURIComponent(org.slug)}`}
                      className={buttonVariants({ variant: 'link', size: 'sm' })}
                    >
                      Turnover and limit
                    </Link>
                  </span>
                ),
              },
            ]}
          />
        </Card>
      </div>
    </Page>
  );
}

function billingDetail(l: Location): string {
  if (l.archivedAt) return `Archived ${day(l.archivedAt)}`;
  const { state, paidUntil } = l.billing;
  const sub = l.latestSubscription;
  if (state === 'trial') {
    return sub && ['active', 'pending'].includes(sub.status)
      ? `Trial until ${day(paidUntil)}, automatic payments set up`
      : `Trial until ${day(paidUntil)}, no automatic payments yet`;
  }
  if (state === 'paid') {
    return sub?.status === 'past_due'
      ? `Paid until ${day(paidUntil)}, last renewal failed`
      : `Paid until ${day(paidUntil)}`;
  }
  if (state === 'grace') return `Renewal overdue since ${day(paidUntil)}, still taking bookings`;
  return `New bookings paused since ${day(paidUntil)}`;
}

function paymentSetup(org: Detail): string {
  const parts: string[] = [];
  if (org.stripeConnected) {
    parts.push(
      org.stripeChargesEnabled
        ? 'Stripe account connected and taking payments'
        : 'Stripe account connected, setup not finished',
    );
  }
  if (org.cashfreeOwnKeys) parts.push('Uses their own Cashfree account');
  if (org.cashfreeVendorStatus) {
    parts.push(
      org.cashfreeVendorStatus === 'ACTIVE'
        ? 'Cashfree payouts go to their bank'
        : 'Cashfree payout account under review',
    );
  }
  return parts.length
    ? parts.join('. ')
    : "Not set up. Online payments settle to UdyamFlow's account.";
}

function invoiceSetup(org: Detail): string {
  const provider = org.invoiceProvider ?? 'none';
  const label = INVOICE_PROVIDER[provider] ?? 'Other';
  if (provider === 'none') return label;
  const needsConnection = provider === 'freshbooks' || provider === 'zoho_books';
  const connected = !needsConnection || org.connectedIntegrations.includes(provider);
  return [
    label,
    needsConnection ? (connected ? 'connected' : 'not connected') : null,
    org.autoInvoice ? 'issued automatically when a booking is paid' : 'issued by hand',
  ]
    .filter(Boolean)
    .join(', ');
}
