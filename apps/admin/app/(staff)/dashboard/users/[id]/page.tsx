import { Badge, Card, CardHeader, EmptyState, Page, PageHeader } from '@udyamflow/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { count, day, dayTime, memberRole } from '@/lib/format';
import { userDetail } from '@/lib/queries';
import { requireStaff } from '@/lib/staff';
import { type LinkColumn, LinkList } from '../../../link-list';
import { Facts } from '../../../ui';

export const metadata: Metadata = { title: 'User' };

const ORG_COLUMNS: LinkColumn[] = [
  { key: 'name', header: 'Organization', width: 'minmax(0,1.6fr)' },
  { key: 'role', header: 'Role', width: '8rem' },
  { key: 'joined', header: 'Joined', width: '8rem', mobileLabel: true },
];

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const user = await userDetail(id);
  if (!user) notFound();

  return (
    <Page>
      <PageHeader
        back={
          <Link href="/dashboard/users" className="inline-flex items-center gap-1 hover:text-ink">
            <ChevronLeft aria-hidden className="size-4" />
            All users
          </Link>
        }
        title={user.name}
        description={user.email}
        actions={user.role === 'admin' ? <Badge tone="brand">UdyamFlow staff</Badge> : null}
      />

      <div className="space-y-6">
        <Card>
          <CardHeader title="Account" />
          <Facts
            items={[
              { label: 'Signed up', value: day(user.createdAt) },
              {
                label: 'Email',
                value: user.emailVerified ? 'Confirmed' : 'Not confirmed yet',
              },
              {
                label: 'Last active',
                value: user.lastActive
                  ? `${dayTime(user.lastActive)}, India time`
                  : 'Never signed in',
              },
              {
                label: 'Signed in on',
                value: count(user.openSessions, 'device'),
              },
              {
                label: 'Access',
                value:
                  user.role === 'admin'
                    ? 'UdyamFlow staff: can use this panel'
                    : 'Business account',
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader
            title="Organizations"
            description={count(user.memberships.length, 'organization')}
          />
          <LinkList
            caption="Organizations"
            columns={ORG_COLUMNS}
            empty={
              <EmptyState
                title="Not part of any organization"
                body="They signed up but haven't created or joined a business."
              />
            }
            rows={user.memberships.map((m) => ({
              key: m.organizationId,
              href: `/dashboard/organizations/${m.organizationId}`,
              label: `Open ${m.name}`,
              cells: {
                name: (
                  <>
                    <span className="block truncate text-ink">{m.name}</span>
                    <span className="block truncate text-xs font-normal text-ink-soft">
                      /{m.slug}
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
      </div>
    </Page>
  );
}
