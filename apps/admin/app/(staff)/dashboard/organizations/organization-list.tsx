import type { ReactNode } from 'react';
import { day, professionName } from '@/lib/format';
import { type LinkColumn, LinkList } from '../../link-list';

type OrgRow = {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  profession: string | null;
  memberCount: number;
  locationCount: number;
  bookingCount: number;
};

const COLUMNS: LinkColumn[] = [
  { key: 'name', header: 'Organization', width: 'minmax(0,1.6fr)' },
  { key: 'profession', header: 'Kind', width: 'minmax(0,1fr)', hideOnMobile: true },
  { key: 'members', header: 'Team', width: '5rem', align: 'end', mobileLabel: true },
  { key: 'locations', header: 'Locations', width: '6rem', align: 'end', mobileLabel: true },
  { key: 'bookings', header: 'Bookings', width: '6rem', align: 'end', mobileLabel: true },
  { key: 'created', header: 'Signed up', width: '8rem', mobileLabel: true },
];

// Rendered on the server; LinkList makes each row open the detail page.
export function OrganizationList({
  orgs,
  caption,
  empty,
}: {
  orgs: OrgRow[];
  caption: string;
  empty?: ReactNode;
}) {
  return (
    <LinkList
      caption={caption}
      empty={empty}
      columns={COLUMNS}
      rows={orgs.map((o) => ({
        key: o.id,
        href: `/dashboard/organizations/${o.id}`,
        label: `Open ${o.name}`,
        cells: {
          name: (
            <>
              <span className="block truncate text-ink">{o.name}</span>
              <span className="block truncate text-xs font-normal text-ink-soft">/{o.slug}</span>
            </>
          ),
          profession: professionName(o.profession),
          members: <span className="tabular-nums">{o.memberCount}</span>,
          locations: <span className="tabular-nums">{o.locationCount}</span>,
          bookings: <span className="tabular-nums">{o.bookingCount.toLocaleString('en-IN')}</span>,
          created: day(o.createdAt),
        },
      }))}
    />
  );
}
