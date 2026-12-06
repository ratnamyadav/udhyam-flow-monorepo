'use client';

import { type Column, DataList } from '@udyamflow/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

export type LinkColumn = Omit<Column<LinkRow>, 'cell'>;

export type LinkRow = {
  key: string;
  href: string;
  /** Accessible name for the row ("Open Sunrise Clinic"). */
  label: string;
  /** Cell content by column key, rendered on the server. */
  cells: Record<string, ReactNode>;
};

// DataList whose rows open a detail page. The whole row is a button for
// keyboard and pointer users; the first cell is also a real link so staff can
// open a row in a new tab (it's skipped in the tab order to avoid a second
// stop per row).
export function LinkList({
  rows,
  columns,
  caption,
  empty,
}: {
  rows: LinkRow[];
  columns: LinkColumn[];
  caption: string;
  empty?: ReactNode;
}) {
  const router = useRouter();
  return (
    <DataList
      rows={rows}
      caption={caption}
      empty={empty}
      rowKey={(r) => r.key}
      rowLabel={(r) => r.label}
      onRowClick={(r) => router.push(r.href)}
      columns={columns.map((c, i) => ({
        ...c,
        cell: (r: LinkRow) =>
          i === 0 ? (
            <Link
              href={r.href}
              tabIndex={-1}
              className="pointer-events-auto block min-w-0 hover:underline hover:decoration-border-strong hover:underline-offset-4"
            >
              {r.cells[c.key]}
            </Link>
          ) : (
            r.cells[c.key]
          ),
      }))}
    />
  );
}
