import { Button, buttonVariants, Input } from '@udyamflow/ui';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';

export const PAGE_SIZE = 50;

export function parsePage(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 10_000 ? n : 1;
}

export function hrefWith(basePath: string, params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && !(k === 'page' && Number(v) <= 1)) qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `${basePath}?${s}` : basePath;
}

// GET search form: the query lives in the URL so results can be shared and
// the back button works.
export function SearchForm({
  basePath,
  q,
  label,
  placeholder,
  keep,
}: {
  basePath: string;
  q?: string;
  label: string;
  placeholder: string;
  /** Other query params to carry through a new search. */
  keep?: Record<string, string | undefined>;
}) {
  return (
    <search>
      <form action={basePath} className="flex flex-wrap items-center gap-2">
        {Object.entries(keep ?? {}).map(([k, v]) =>
          v ? <input key={k} type="hidden" name={k} value={v} /> : null,
        )}
        <div className="relative min-w-0 flex-1 basis-60">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft"
          />
          <Input
            type="search"
            name="q"
            defaultValue={q}
            aria-label={label}
            placeholder={placeholder}
            className="pl-9"
            maxLength={100}
          />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
        {q ? (
          <Link
            href={hrefWith(basePath, keep ?? {})}
            className={buttonVariants({ variant: 'ghost' })}
          >
            Clear
          </Link>
        ) : null}
      </form>
    </search>
  );
}

export function Pager({
  basePath,
  params,
  page,
  hasMore,
}: {
  basePath: string;
  params: Record<string, string | undefined>;
  page: number;
  hasMore: boolean;
}) {
  if (page <= 1 && !hasMore) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 px-5 py-3">
      {page > 1 ? (
        <Link
          href={hrefWith(basePath, { ...params, page: page - 1 })}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <ChevronLeft aria-hidden />
          Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-ink-mute tabular-nums">Page {page}</span>
      {hasMore ? (
        <Link
          href={hrefWith(basePath, { ...params, page: page + 1 })}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Next
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

// A two-column list of facts ("Created", "6 Dec 2026"). Stacks on phones.
export function Facts({ items }: { items: Array<{ label: string; value: React.ReactNode }> }) {
  return (
    <dl className="divide-y divide-border">
      {items.map((item) => (
        <div
          key={item.label}
          className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
        >
          <dt className="text-ink-mute">{item.label}</dt>
          <dd className="min-w-0 text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
