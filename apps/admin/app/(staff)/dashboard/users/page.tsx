import { Badge, buttonVariants, Card, EmptyState, Page, PageHeader } from '@udyamflow/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { day } from '@/lib/format';
import { requireStaffCaller } from '@/lib/staff';
import { type LinkColumn, LinkList } from '../../link-list';
import { PAGE_SIZE, Pager, parsePage, SearchForm } from '../../ui';

export const metadata: Metadata = { title: 'Users' };

const BASE = '/dashboard/users';

const COLUMNS: LinkColumn[] = [
  { key: 'name', header: 'Person', width: 'minmax(0,1.6fr)' },
  { key: 'access', header: 'Access', width: '9rem' },
  { key: 'verified', header: 'Email', width: '8rem', hideOnMobile: true },
  { key: 'joined', header: 'Signed up', width: '8rem', mobileLabel: true },
];

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q: rawQ, page: rawPage } = await searchParams;
  const q = rawQ?.trim().slice(0, 100) || undefined;
  const page = parsePage(rawPage);
  const caller = await requireStaffCaller();
  const rows = await caller.admin.listUsers({
    query: q,
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  });
  const users = rows.slice(0, PAGE_SIZE);

  return (
    <Page>
      <PageHeader
        title="Users"
        description="Everyone with a UdyamFlow account, newest first. Open one to see their organizations."
      />
      <div className="space-y-4">
        <SearchForm basePath={BASE} q={q} label="Search users" placeholder="Name or email" />
        <Card>
          <LinkList
            caption={q ? `Users matching ${q}` : 'Users'}
            columns={COLUMNS}
            empty={
              q ? (
                <EmptyState
                  title={`No one matches "${q}"`}
                  body="Search by name or email address."
                  action={
                    <Link href={BASE} className={buttonVariants({ variant: 'outline' })}>
                      Show everyone
                    </Link>
                  }
                />
              ) : page > 1 ? (
                <EmptyState
                  title="No more users"
                  action={
                    <Link href={BASE} className={buttonVariants({ variant: 'outline' })}>
                      Back to the first page
                    </Link>
                  }
                />
              ) : (
                <EmptyState title="No users yet" />
              )
            }
            rows={users.map((u) => ({
              key: u.id,
              href: `${BASE}/${u.id}`,
              label: `Open ${u.name}`,
              cells: {
                name: (
                  <>
                    <span className="block truncate text-ink">{u.name}</span>
                    <span className="block truncate text-xs font-normal text-ink-soft">
                      {u.email}
                    </span>
                  </>
                ),
                access:
                  u.role === 'admin' ? (
                    <Badge tone="brand">UdyamFlow staff</Badge>
                  ) : (
                    'Business account'
                  ),
                verified: u.emailVerified ? 'Confirmed' : 'Not confirmed',
                joined: day(u.createdAt),
              },
            }))}
          />
          <div className="border-t border-border empty:hidden">
            <Pager basePath={BASE} params={{ q }} page={page} hasMore={rows.length > PAGE_SIZE} />
          </div>
        </Card>
      </div>
    </Page>
  );
}
