import type { ReactNode } from 'react';
import { cn } from '../cn';

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** CSS grid track, e.g. '1.4fr' or '120px'. Default '1fr'. */
  width?: string;
  align?: 'start' | 'end';
  /** Hide this column in the stacked phone layout (it's in the primary cell). */
  hideOnMobile?: boolean;
  /** Show this column's header as a label in the stacked layout. */
  mobileLabel?: boolean;
};

/**
 * A table on wide screens and labelled stacked cards on phones, from one
 * column definition. Rows can be clickable (onRowClick) — then each row is a
 * real button for keyboard users; put interactive cells (menus) in `actions`.
 */
export function DataList<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  rowLabel,
  actions,
  caption,
  className,
  empty,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Accessible name for a clickable row ("Open booking for Meera, 10:30"). */
  rowLabel?: (row: T) => string;
  actions?: (row: T) => ReactNode;
  caption?: string;
  className?: string;
  empty?: ReactNode;
}) {
  const template = [...columns.map((c) => c.width ?? '1fr'), ...(actions ? ['auto'] : [])].join(
    ' ',
  );
  if (!rows.length && empty) return <>{empty}</>;
  return (
    <div className={cn('w-full', className)}>
      <div
        aria-hidden
        className="hidden border-b border-border px-5 py-2.5 text-xs font-medium text-ink-soft md:grid md:gap-4"
        style={{ gridTemplateColumns: template }}
      >
        {columns.map((c) => (
          <div key={c.key} className={c.align === 'end' ? 'text-right' : undefined}>
            {c.header}
          </div>
        ))}
        {actions ? <div /> : null}
      </div>
      <ul aria-label={caption} className="divide-y divide-border">
        {rows.map((row) => {
          const cells = columns.map((c, i) => (
            <div
              key={c.key}
              className={cn(
                'min-w-0',
                c.align === 'end' && 'md:text-right',
                c.hideOnMobile && 'hidden md:block',
                i === 0 && 'font-medium text-ink',
              )}
            >
              {c.mobileLabel ? (
                <span className="mr-1.5 text-xs text-ink-soft md:hidden">{c.header}</span>
              ) : null}
              {c.cell(row)}
            </div>
          ));
          return (
            <li
              key={rowKey(row)}
              className={cn(
                'relative flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 text-sm text-ink-mute md:grid',
                onRowClick && 'hover:bg-surface-mute',
              )}
              style={{ gridTemplateColumns: template }}
            >
              {onRowClick ? (
                <button
                  type="button"
                  aria-label={rowLabel?.(row)}
                  onClick={() => onRowClick(row)}
                  className="absolute inset-0 z-0 cursor-pointer"
                />
              ) : null}
              <div
                className={cn(
                  'contents [&>*]:relative [&>*]:z-[1] max-md:[&>*:first-child]:basis-full',
                  onRowClick &&
                    '[&>*]:pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_input]:pointer-events-auto',
                )}
              >
                {cells}
              </div>
              {actions ? (
                <div className="relative z-[2] ml-auto flex items-center gap-1">{actions(row)}</div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
