import { buttonVariants, Card, EmptyState, Page, PageHeader } from '@udyamflow/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireStaffCaller } from '@/lib/staff';
import { PAGE_SIZE, Pager, parsePage, SearchForm } from '../../ui';
import { OrganizationList } from './organization-list';

export const metadata: Metadata = { title: 'Organizations' };

const BASE = '/dashboard/organizations';

export default async function AdminOrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q: rawQ, page: rawPage } = await searchParams;
  const q = rawQ?.trim().slice(0, 100) || undefined;
  const page = parsePage(rawPage);
  const caller = await requireStaffCaller();
  const rows = await caller.admin.listOrganizations({
    query: q,
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  });
  const orgs = rows.slice(0, PAGE_SIZE);

  return (
    <Page>
      <PageHeader
        title="Organizations"
        description="Every business on UdyamFlow, newest first. Open one to see its team, locations and billing."
      />
      <div className="space-y-4">
        <SearchForm
          basePath={BASE}
          q={q}
          label="Search organizations"
          placeholder="Name or booking link"
        />
        <Card>
          <OrganizationList
            orgs={orgs}
            caption={q ? `Organizations matching ${q}` : 'Organizations'}
            empty={
              q ? (
                <EmptyState
                  title={`No organizations match "${q}"`}
                  body="Search by business name or the end of its booking link."
                  action={
                    <Link href={BASE} className={buttonVariants({ variant: 'outline' })}>
                      Show all organizations
                    </Link>
                  }
                />
              ) : page > 1 ? (
                <EmptyState
                  title="No more organizations"
                  action={
                    <Link href={BASE} className={buttonVariants({ variant: 'outline' })}>
                      Back to the first page
                    </Link>
                  }
                />
              ) : (
                <EmptyState
                  title="No organizations yet"
                  body="Businesses appear here as soon as they finish signing up."
                />
              )
            }
          />
          <div className="border-t border-border empty:hidden">
            <Pager basePath={BASE} params={{ q }} page={page} hasMore={rows.length > PAGE_SIZE} />
          </div>
        </Card>
      </div>
    </Page>
  );
}
