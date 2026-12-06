import {
  APPROACHING_RATIO,
  financialYearRange,
  formatLakh,
  GST_LIMIT_SERVICES_CENTS,
  type LimitSource,
  resolveTurnoverLimit,
  turnoverLevel,
} from '@udyamflow/api/gst';
import { getFyTurnover, getPlatformTurnoverLimit } from '@udyamflow/api/gst-turnover';
import { db } from '@udyamflow/db';
import {
  Badge,
  buttonVariants,
  Card,
  CardBody,
  CardHeader,
  cn,
  DataList,
  EmptyState,
  Notice,
  Page,
  PageHeader,
} from '@udyamflow/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { count } from '@/lib/format';
import { gstStorePage } from '@/lib/queries';
import { requireStaff } from '@/lib/staff';
import { hrefWith, PAGE_SIZE, Pager, parsePage, SearchForm } from '../ui';
import { PlatformLimitForm, StoreLimitForm } from './limit-forms';

// GST registration limits: the platform default (₹20 lakh unless changed)
// and per-store overrides, with each store's financial-year turnover through
// UdyamFlow. Stores can also set their own limit in Settings → Invoicing.

export const metadata: Metadata = { title: 'GST limits' };

const BASE = '/gst';
const MIN_LIMIT_CENTS = 1_00_000_00; // lowest limit an admin or store can set

const SOURCE: Record<LimitSource, string> = {
  store: 'Own limit',
  state: 'State rule (₹10 lakh)',
  platform: 'Platform default',
  statutory: 'Statutory',
};

type Store = Awaited<ReturnType<typeof gstStorePage>>[number] & {
  limitCents: number;
  source: LimitSource;
  turnoverCents: number;
  level: 'ok' | 'approaching' | 'exceeded';
};

export default async function GstAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; show?: string }>;
}) {
  await requireStaff();
  const { q: rawQ, page: rawPage, show: rawShow } = await searchParams;
  const q = rawQ?.trim().slice(0, 100) || undefined;
  const page = parsePage(rawPage);
  const attentionView = rawShow === 'attention';
  const fy = financialYearRange(new Date());

  // Turnover is two grouped sums over the financial year. Only stores that
  // could be near any limit (≥80% of the lowest one allowed) are candidates
  // for "needs attention", so that view never loads every store.
  const [platformCents, turnover] = await Promise.all([
    getPlatformTurnoverLimit(db),
    getFyTurnover(db),
  ]);
  const candidateIds = [...turnover]
    .filter(([, cents]) => cents >= MIN_LIMIT_CENTS * APPROACHING_RATIO)
    .map(([id]) => id);

  const withLimit = (rows: Awaited<ReturnType<typeof gstStorePage>>): Store[] =>
    rows.map((s) => {
      const limit = resolveTurnoverLimit({
        storeCents: s.storeCents,
        platformCents,
        stateCode: s.stateCode,
      });
      const cents = turnover.get(s.id) ?? 0;
      return {
        ...s,
        ...limit,
        turnoverCents: cents,
        level: turnoverLevel(cents, limit.limitCents),
      };
    });

  const RANK = { exceeded: 0, approaching: 1, ok: 2 } as const;
  const attention = candidateIds.length
    ? withLimit(await gstStorePage({ ids: candidateIds, limit: candidateIds.length, offset: 0 }))
        .filter((s) => !s.registered && s.level !== 'ok')
        .sort((a, b) => RANK[a.level] - RANK[b.level] || b.turnoverCents - a.turnoverCents)
    : [];
  const mustRegister = attention.filter((s) => s.level === 'exceeded').length;

  let stores: Store[];
  let hasMore: boolean;
  if (attentionView) {
    const needle = q?.toLowerCase();
    const matching = needle
      ? attention.filter(
          (s) => s.name.toLowerCase().includes(needle) || s.slug.toLowerCase().includes(needle),
        )
      : attention;
    stores = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    hasMore = matching.length > page * PAGE_SIZE;
  } else {
    const rows = await gstStorePage({
      query: q,
      limit: PAGE_SIZE + 1,
      offset: (page - 1) * PAGE_SIZE,
    });
    stores = withLimit(rows.slice(0, PAGE_SIZE));
    hasMore = rows.length > PAGE_SIZE;
  }

  const show = attentionView ? 'attention' : undefined;

  return (
    <Page>
      <PageHeader
        title="GST registration limits"
        description={`Turnover through UdyamFlow in financial year ${fy.label}, and the limit each store must register at.`}
      />

      <div className="space-y-6">
        {mustRegister > 0 && !attentionView ? (
          <Notice
            tone="danger"
            title={`${count(mustRegister, 'store has', 'stores have')} crossed the limit without a GSTIN`}
            action={
              <Link
                href={hrefWith(BASE, { show: 'attention' })}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Show them
              </Link>
            }
          >
            They must register for GST within 30 days of crossing it.
          </Notice>
        ) : null}

        <Card>
          <CardHeader
            title="Platform default"
            description={`Now ${formatLakh(platformCents ?? GST_LIMIT_SERVICES_CENTS)}${platformCents ? '' : ', the statutory limit'}. A store's own limit and the ₹10 lakh state rule take precedence.`}
          />
          <CardBody>
            <PlatformLimitForm rupees={platformCents ? String(platformCents / 100) : ''} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Stores"
            description="Leave a store's own limit empty to use the default."
            actions={
              <nav aria-label="Which stores" className="flex gap-1">
                <ViewLink href={hrefWith(BASE, { q })} current={!attentionView}>
                  All stores
                </ViewLink>
                <ViewLink href={hrefWith(BASE, { q, show: 'attention' })} current={attentionView}>
                  Needs attention ({attention.length})
                </ViewLink>
              </nav>
            }
          />
          <div className="border-b border-border px-5 py-4">
            <SearchForm
              basePath={BASE}
              q={q}
              label="Search stores"
              placeholder="Name or booking link"
              keep={{ show }}
            />
          </div>
          <DataList<Store>
            caption="Stores"
            rows={stores}
            rowKey={(s) => s.id}
            empty={
              <EmptyState
                title={
                  q
                    ? `No stores match "${q}"`
                    : attentionView
                      ? 'No store needs attention'
                      : 'No stores yet'
                }
                body={
                  attentionView && !q
                    ? 'Every unregistered store is under 80% of its limit.'
                    : undefined
                }
                action={
                  q || attentionView ? (
                    <Link href={BASE} className={buttonVariants({ variant: 'outline' })}>
                      Show all stores
                    </Link>
                  ) : undefined
                }
              />
            }
            columns={[
              {
                key: 'store',
                header: 'Store',
                width: 'minmax(0,1.4fr)',
                cell: (s) => (
                  <Link
                    href={`/dashboard/organizations/${s.id}`}
                    className="pointer-events-auto block min-w-0 hover:underline hover:decoration-border-strong hover:underline-offset-4"
                  >
                    <span className="block truncate text-ink">{s.name}</span>
                    <span className="block truncate text-xs font-normal text-ink-soft">
                      /{s.slug}
                    </span>
                  </Link>
                ),
              },
              {
                key: 'gst',
                header: 'GST',
                width: 'minmax(0,1fr)',
                mobileLabel: true,
                cell: (s) =>
                  s.registered ? (
                    <span className="tabular-nums">{s.gstin ?? 'Registered'}</span>
                  ) : (
                    'Not registered'
                  ),
              },
              {
                key: 'turnover',
                header: `Turnover FY ${fy.label}`,
                width: 'minmax(0,1fr)',
                mobileLabel: true,
                cell: (s) => (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">{formatLakh(s.turnoverCents)}</span>
                    {!s.registered && s.level !== 'ok' ? (
                      <Badge tone={s.level === 'exceeded' ? 'danger' : 'warning'}>
                        {s.level === 'exceeded' ? 'Must register' : 'Near the limit'}
                      </Badge>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'limit',
                header: 'Limit',
                width: 'minmax(0,1fr)',
                mobileLabel: true,
                cell: (s) => (
                  <span>
                    <span className="tabular-nums">{formatLakh(s.limitCents)}</span>
                    <span className="block text-xs text-ink-soft">{SOURCE[s.source]}</span>
                  </span>
                ),
              },
            ]}
            actions={(s) => (
              <StoreLimitForm
                organizationId={s.id}
                storeName={s.name}
                rupees={s.storeCents ? String(s.storeCents / 100) : ''}
              />
            )}
          />
          <div className="border-t border-border empty:hidden">
            <Pager basePath={BASE} params={{ q, show }} page={page} hasMore={hasMore} />
          </div>
        </Card>

        <details className="group rounded-[var(--radius-container)] border border-border bg-surface">
          <summary className="flex min-h-11 cursor-pointer items-center px-5 text-sm font-medium text-ink">
            How the limit works
          </summary>
          <div className="space-y-2 border-t border-border px-5 py-4 text-sm text-ink-mute">
            <p>
              Service businesses must register for GST within 30 days of their turnover crossing the
              limit in a financial year: ₹20 lakh, or ₹10 lakh in Manipur, Mizoram, Nagaland and
              Tripura.
            </p>
            <p>
              Unregistered stores issue bills of supply and are warned at 80% of the limit and when
              they cross it. Registered stores charge GST on every invoice.
            </p>
            <p>
              Turnover here counts only paid INR bookings and membership payments taken through
              UdyamFlow.
            </p>
          </div>
        </details>
      </div>
    </Page>
  );
}

function ViewLink({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'sm' }),
        current && 'bg-surface-mute text-ink',
      )}
    >
      {children}
    </Link>
  );
}
