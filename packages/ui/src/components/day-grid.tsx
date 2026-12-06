'use client';

import { BOOKING_STATUS_LABEL, formatTime } from '@udyamflow/tokens';
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react';
import { cn } from '../cn';

/**
 * The appointment-book page: one column per person / court / room, time down
 * the side, bookings as blocks, a marigold line at "now". This is UdyamFlow's
 * signature element — the owner dashboard and the landing page both use it.
 *
 * Purely presentational: pass columns and blocks; times are laid out in the
 * business's timezone.
 */

export type DayGridColumn = { id: string; name: string; detail?: string };

export type DayGridBlock = {
  id: string;
  columnId: string;
  start: Date | string;
  end: Date | string;
  title: string;
  detail?: string;
  /** Booking status; drives the block's treatment. */
  status?: string;
  /** Extra marker, e.g. "Unpaid". */
  flag?: string;
};

type Props = {
  columns: DayGridColumn[];
  blocks: DayGridBlock[];
  timeZone: string;
  /** Visible hours in the business's local time, e.g. [8, 20]. Expands to fit blocks. */
  hours?: [number, number];
  /** Pass to show the "now" line (only when the grid shows today). */
  now?: Date | null;
  /** Minutes per row unit. */
  step?: 15 | 30 | 60;
  onBlockSelect?: (block: DayGridBlock) => void;
  /** Clicking empty time in a column (mouse/touch; keyboard users use a "New booking" button). */
  onEmptySelect?: (columnId: string, minutesFromMidnight: number) => void;
  label: string;
  className?: string;
  /** Height of one hour in px. */
  hourHeight?: number;
  renderBlock?: (block: DayGridBlock) => ReactNode;
  /** 12/24h override; default follows locale. */
  hour12?: boolean;
};

function minutesInZone(d: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

const toDate = (d: Date | string) => (d instanceof Date ? d : new Date(d));

const TREATMENT: Record<string, string> = {
  confirmed: 'bg-surface border-border-strong text-ink before:bg-ink',
  completed: 'bg-success-soft border-transparent text-ink before:bg-success',
  pending_payment:
    'bg-warning-soft border-transparent text-ink before:bg-warning bg-[repeating-linear-gradient(135deg,transparent_0_6px,color-mix(in_srgb,var(--color-warning)_8%,transparent)_6px_12px)]',
  no_show: 'bg-danger-soft border-transparent text-ink before:bg-danger',
  cancelled:
    'bg-transparent border-dashed border-border-strong text-ink-soft line-through before:bg-transparent',
  expired: 'bg-transparent border-dashed border-border text-ink-soft before:bg-transparent',
};

export function DayGrid({
  columns,
  blocks,
  timeZone,
  hours = [8, 20],
  now,
  step = 30,
  onBlockSelect,
  onEmptySelect,
  label,
  className,
  hourHeight = 64,
  renderBlock,
  hour12,
}: Props) {
  const placed = useMemo(
    () =>
      blocks.map((b) => {
        const s = toDate(b.start);
        const e = toDate(b.end);
        const sm = minutesInZone(s, timeZone);
        let em = minutesInZone(e, timeZone);
        if (em <= sm) em = 24 * 60; // runs past midnight
        return { b, s, e, sm, em };
      }),
    [blocks, timeZone],
  );

  const [startH, endH] = useMemo(() => {
    let lo = hours[0] * 60;
    let hi = hours[1] * 60;
    for (const p of placed) {
      lo = Math.min(lo, Math.floor(p.sm / 60) * 60);
      hi = Math.max(hi, Math.ceil(p.em / 60) * 60);
    }
    return [lo / 60, Math.min(24, hi / 60)];
  }, [placed, hours]);

  const span = (endH - startH) * 60;
  const pxPerMin = hourHeight / 60;
  const height = span * pxPerMin;

  const nowMin = now ? minutesInZone(now, timeZone) : null;
  const showNow = nowMin !== null && nowMin >= startH * 60 && nowMin <= endH * 60;

  const hourMarks = Array.from({ length: endH - startH + 1 }, (_, i) => startH + i);
  const labelFor = (h: number) => {
    const d = new Date(Date.UTC(2020, 0, 1, h, 0));
    return formatTime(d, 'UTC', { hour12 }).replace(/:00(?=\s|$)/, '');
  };

  const fmt = (d: Date) => formatTime(d, timeZone, { hour12 });
  const template = `56px repeat(${Math.max(columns.length, 1)}, minmax(168px, 1fr))`;

  return (
    <section
      aria-label={label}
      className={cn(
        'relative overflow-x-auto rounded-[var(--radius-container)] border border-border bg-surface',
        className,
      )}
    >
      <div className="grid min-w-full" style={{ gridTemplateColumns: template }}>
        {/* Column heads */}
        <div className="sticky left-0 z-20 border-b border-border bg-surface" />
        {columns.map((c) => (
          <div
            key={c.id}
            className="min-w-0 border-b border-l border-border bg-surface px-3 py-2.5"
          >
            <div className="truncate font-display text-base font-semibold leading-tight text-ink">
              {c.name}
            </div>
            {c.detail ? <div className="truncate text-xs text-ink-soft">{c.detail}</div> : null}
          </div>
        ))}
      </div>
      <div className="relative grid min-w-full" style={{ gridTemplateColumns: template }}>
        {/* Time gutter */}
        <div className="sticky left-0 z-10 bg-surface" style={{ height }} aria-hidden>
          {hourMarks.slice(0, -1).map((h) => (
            <div
              key={h}
              className="absolute right-2 -translate-y-1/2 font-display text-xs tabular-nums text-ink-soft [font-stretch:85%]"
              style={{ top: (h - startH) * hourHeight + (h === startH ? 8 : 0) }}
            >
              {labelFor(h)}
            </div>
          ))}
        </div>

        {/* Columns */}
        {columns.map((c) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: pointer shortcut only; keyboard users use the page's New booking action
          <div
            key={c.id}
            className="relative border-l border-border bg-bg"
            style={
              {
                height,
                backgroundImage: `repeating-linear-gradient(to bottom, var(--color-border) 0 1px, transparent 1px ${hourHeight}px), repeating-linear-gradient(to bottom, transparent 0 ${hourHeight / 2}px, color-mix(in srgb, var(--color-border) 55%, transparent) ${hourHeight / 2}px ${hourHeight / 2 + 1}px, transparent ${hourHeight / 2 + 1}px ${hourHeight}px)`,
              } as CSSProperties
            }
            onClick={
              onEmptySelect
                ? (e) => {
                    if (e.target !== e.currentTarget) return;
                    const y = e.nativeEvent.offsetY;
                    const m = startH * 60 + Math.floor(y / pxPerMin / step) * step;
                    onEmptySelect(c.id, m);
                  }
                : undefined
            }
          >
            {placed
              .filter((p) => p.b.columnId === c.id)
              .map(({ b, s, e, sm, em }) => {
                const top = (sm - startH * 60) * pxPerMin;
                const h = Math.max((em - sm) * pxPerMin, 26);
                const short = h < 44;
                const status = b.status ?? 'confirmed';
                const aria = `${fmt(s)} to ${fmt(e)}, ${b.title}${b.detail ? `, ${b.detail}` : ''}, ${BOOKING_STATUS_LABEL[status] ?? status}${b.flag ? `, ${b.flag}` : ''}`;
                const inner = renderBlock ? (
                  renderBlock(b)
                ) : (
                  <>
                    <span
                      className={cn('flex min-w-0 items-baseline gap-1.5', short && 'flex-nowrap')}
                    >
                      <span className="shrink-0 font-display text-xs font-semibold tabular-nums [font-stretch:85%]">
                        {fmt(s)}
                      </span>
                      <span className="truncate text-sm font-semibold leading-snug">{b.title}</span>
                    </span>
                    {!short && b.detail ? (
                      <span className="block truncate text-xs text-ink-mute">{b.detail}</span>
                    ) : null}
                    {!short && b.flag ? (
                      <span className="mt-auto block text-xs font-semibold text-warning">
                        {b.flag}
                      </span>
                    ) : null}
                  </>
                );
                const cls = cn(
                  'absolute inset-x-1.5 flex flex-col overflow-hidden rounded-[var(--radius-control)] border py-1 pl-3 pr-2 text-left',
                  "before:absolute before:inset-y-1 before:left-1 before:w-[3px] before:rounded-full before:content-['']",
                  TREATMENT[status] ?? TREATMENT.confirmed,
                  onBlockSelect &&
                    'cursor-pointer transition-shadow hover:shadow-pop focus-visible:z-10',
                );
                const style = { top: top + 1, height: h - 2 };
                return onBlockSelect ? (
                  <button
                    key={b.id}
                    type="button"
                    aria-label={aria}
                    className={cls}
                    style={style}
                    onClick={() => onBlockSelect(b)}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={b.id} role="img" aria-label={aria} className={cls} style={style}>
                    {inner}
                  </div>
                );
              })}
          </div>
        ))}
        {showNow && nowMin !== null ? (
          <div
            aria-hidden
            className="pointer-events-none absolute left-[51px] right-0 z-[5] flex -translate-y-1/2 items-center"
            style={{ top: (nowMin - startH * 60) * pxPerMin }}
          >
            <span className="size-2.5 rounded-full bg-brand ring-2 ring-surface" />
            <span className="h-[2px] flex-1 bg-brand" />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Re-renders every minute so a "now" line moves. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
