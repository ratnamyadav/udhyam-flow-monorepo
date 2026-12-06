'use client';

import { cn } from '@udyamflow/ui';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { addDaysYmd } from '@/lib/timezones';
import { dayNumberLabel, monthLabel, spokenDay, weekdayLabel } from './format';
import { RadioGroup } from './radio';

export const STRIP_DAYS = 14;

function firstOfMonth(ymd: string) {
  return `${ymd.slice(0, 7)}-01`;
}
function nextMonth(ymd: string) {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/**
 * Two weeks of days at a time, as a radio group. Days with no free times
 * are muted and say so; "Earlier"/"Later" and the month picker move the
 * window across the whole booking horizon.
 */
export function DateStrip({
  today,
  lastDay,
  windowStart,
  onWindowChange,
  date,
  onPick,
  counts,
  locale,
  onPrefetch,
  labelId,
}: {
  today: string;
  /** Last bookable day (the server allows 90 days ahead). */
  lastDay: string;
  windowStart: string;
  onWindowChange: (start: string) => void;
  date: string;
  onPick: (ymd: string) => void;
  /** Free-time count per day; undefined while loading. */
  counts: Map<string, number> | undefined;
  locale: string;
  onPrefetch?: (ymd: string) => void;
  labelId: string;
}) {
  const days = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < STRIP_DAYS; i++) {
      const d = addDaysYmd(windowStart, i);
      if (d > lastDay) break;
      out.push(d);
    }
    return out;
  }, [windowStart, lastDay]);

  const months = useMemo(() => {
    const out: string[] = [];
    for (let m = firstOfMonth(today); m <= lastDay; m = nextMonth(m)) out.push(m);
    return out;
  }, [today, lastDay]);

  const scroller = useRef<HTMLDivElement>(null);
  // Keep the picked day in view without scrolling the page.
  useEffect(() => {
    const el = scroller.current;
    const chip = el?.querySelector<HTMLElement>(`[data-day="${date}"]`);
    if (!el || !chip) return;
    const pad = 24;
    if (chip.offsetLeft - pad < el.scrollLeft) {
      el.scrollTo({ left: chip.offsetLeft - pad, behavior: 'smooth' });
    } else if (chip.offsetLeft + chip.offsetWidth + pad > el.scrollLeft + el.clientWidth) {
      el.scrollTo({ left: chip.offsetLeft + chip.offsetWidth + pad - el.clientWidth });
    }
  }, [date]);

  const canBack = windowStart > today;
  const canForward = addDaysYmd(windowStart, STRIP_DAYS) <= lastDay;
  const move = (dir: 1 | -1) => {
    let next = addDaysYmd(windowStart, dir * STRIP_DAYS);
    if (next < today) next = today;
    onWindowChange(next);
  };
  const currentMonth = firstOfMonth(date >= windowStart ? date : windowStart);

  const arrow = (dir: 1 | -1) => {
    const enabled = dir === 1 ? canForward : canBack;
    return (
      <button
        type="button"
        aria-label={dir === 1 ? 'Later dates' : 'Earlier dates'}
        disabled={!enabled}
        onClick={() => move(dir)}
        className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] border border-border-strong bg-surface text-ink hover:bg-surface-mute disabled:opacity-40"
      >
        {dir === 1 ? <ChevronRight className="size-5" /> : <ChevronLeft className="size-5" />}
      </button>
    );
  };

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id={labelId} className="text-base font-semibold text-ink">
          Date
        </h2>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor={`${labelId}-month`}>
            Month
          </label>
          <select
            id={`${labelId}-month`}
            value={currentMonth}
            onChange={(e) => {
              const m = e.target.value;
              onWindowChange(m < today ? today : m);
            }}
            className="h-11 rounded-[var(--radius-control)] border border-border-strong bg-surface px-3 text-base text-ink sm:text-sm"
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m, locale)}
              </option>
            ))}
          </select>
          {arrow(-1)}
          {arrow(1)}
        </div>
      </div>
      <div
        ref={scroller}
        className="-mx-1 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <RadioGroup labelledBy={labelId} className="flex gap-2">
          {days.map((d) => {
            const sel = d === date;
            const count = counts?.get(d);
            const none = count === 0;
            const tabbable = sel || (!days.includes(date) && d === days[0]);
            return (
              // biome-ignore lint/a11y/useSemanticElements: see RadioGroup
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={sel}
                aria-label={`${d === today ? 'Today, ' : ''}${spokenDay(d, locale)}${none ? ', no free times' : ''}`}
                tabIndex={tabbable ? 0 : -1}
                data-day={d}
                onClick={() => onPick(d)}
                onPointerEnter={() => onPrefetch?.(d)}
                onFocus={() => onPrefetch?.(d)}
                className={cn(
                  'flex min-h-14 min-w-16 shrink-0 flex-col items-center justify-center rounded-[var(--radius-control)] border px-2 py-1.5 text-center transition-colors',
                  sel
                    ? 'border-accent bg-accent text-accent-fg'
                    : none
                      ? 'border-border bg-surface-mute text-ink-soft'
                      : 'border-border-strong bg-surface text-ink hover:bg-surface-mute',
                )}
              >
                <span className="text-xs">{d === today ? 'Today' : weekdayLabel(d, locale)}</span>
                <span className="font-display text-sm font-semibold tabular-nums">
                  {dayNumberLabel(d, locale)}
                </span>
                <span className="grid h-4 place-items-center text-xs leading-none" aria-hidden>
                  {sel ? <Check className="size-3.5" strokeWidth={3} /> : none ? 'No times' : null}
                </span>
              </button>
            );
          })}
        </RadioGroup>
      </div>
    </div>
  );
}
