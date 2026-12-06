import {
  buttonVariants,
  Card,
  CardFooter,
  CardHeader,
  EmptyState,
  Page,
  PageHeader,
} from '@udyamflow/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { count } from '@/lib/format';
import { platformNumbers } from '@/lib/queries';
import { requireStaffCaller } from '@/lib/staff';
import { Facts } from '../ui';
import { OrganizationList } from './organizations/organization-list';

export const metadata: Metadata = { title: 'Overview' };

export default async function AdminOverviewPage() {
  const caller = await requireStaffCaller();
  const [numbers, newest] = await Promise.all([
    platformNumbers(),
    caller.admin.listOrganizations({ limit: 8, offset: 0 }),
  ]);
  const s = numbers.locationsByState;
  const split = [
    s.trial && `${s.trial.toLocaleString('en-IN')} on free trial`,
    s.paid && `${s.paid.toLocaleString('en-IN')} paying`,
    s.grace && `${s.grace.toLocaleString('en-IN')} with a payment overdue`,
    s.none && `${s.none.toLocaleString('en-IN')} with bookings paused`,
  ].filter(Boolean);

  return (
    <Page>
      <PageHeader title="Overview" description="UdyamFlow across every business, as of now." />

      <div className="space-y-6">
        <Card>
          <CardHeader title="The platform" />
          <Facts
            items={[
              {
                label: 'Organizations',
                value: `${count(numbers.organizations, 'business', 'businesses')} signed up`,
              },
              {
                label: 'Locations',
                value: (
                  <>
                    {count(numbers.activeLocations, 'active location')}
                    {split.length ? (
                      <span className="block text-ink-mute">{split.join(', ')}</span>
                    ) : null}
                  </>
                ),
              },
              {
                label: 'Bookings',
                value: `${count(numbers.bookingsThisWeek, 'booking')} made in the last 7 days, ${numbers.bookingsThisMonth.toLocaleString('en-IN')} in the last 30`,
              },
              {
                label: 'People',
                value: `${count(numbers.users, 'account')} across owners, team members and staff`,
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="Newest organizations" />
          <OrganizationList
            orgs={newest}
            caption="Newest organizations"
            empty={
              <EmptyState
                title="No organizations yet"
                body="Businesses appear here as soon as they finish signing up."
              />
            }
          />
          {newest.length ? (
            <CardFooter className="justify-start">
              <Link
                href="/dashboard/organizations"
                className={buttonVariants({ variant: 'link', size: 'sm' })}
              >
                See all organizations
              </Link>
            </CardFooter>
          ) : null}
        </Card>
      </div>
    </Page>
  );
}
