'use client';

import { cn, Skeleton } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { slotTime, spokenDay } from './format';
import { RadioGroup } from './radio';

export type Slot = { start: string; end: string; displayTime: string };

export type SlotQueryArgs = {
  orgSlug: string;
  locationId: string;
  resourceId: string;
  serviceId?: string;
  date: string;
};

/** Slots the server already loaded for the opening selection. */
export type InitialSlots = {
  args: SlotQueryArgs;
  data: { slots: Slot[]; timezone: string; date: string };
};

export const sameSlotArgs = (a: SlotQueryArgs, b: SlotQueryArgs) =>
  a.orgSlug === b.orgSlug &&
  a.locationId === b.locationId &&
  a.resourceId === b.resourceId &&
  (a.serviceId ?? null) === (b.serviceId ?? null) &&
  a.date === b.date;

/** One day's free times as a radio group (≥44px targets, check on the pick). */
export function DaySlots({
  args,
  enabled,
  initialSlots,
  selectedStart,
  onSelect,
  timezone,
  locale,
  gridClassName,
  skeletonCount = 8,
  empty,
  label,
  invalid,
  describedBy,
  id,
}: {
  args: SlotQueryArgs;
  enabled: boolean;
  initialSlots?: InitialSlots | null;
  selectedStart: string | null;
  onSelect: (s: Slot) => void;
  timezone: string;
  locale: string;
  /** Tailwind grid-cols-* classes (responsive) for the slot buttons. */
  gridClassName: string;
  skeletonCount?: number;
  /** Shown when the day has no free times. */
  empty: ReactNode;
  label?: string;
  invalid?: boolean;
  describedBy?: string;
  id?: string;
}) {
  const query = trpc.booking.listSlots.useQuery(args, {
    enabled,
    staleTime: 30_000,
    initialData:
      initialSlots && sameSlotArgs(initialSlots.args, args) ? initialSlots.data : undefined,
  });
  const slots = query.data?.slots ?? [];

  if (enabled && query.isLoading) {
    return (
      <div role="status" className={cn('grid min-w-0 gap-[var(--gap,8px)]', gridClassName)}>
        <span className="sr-only">Loading free times</span>
        {Array.from({ length: skeletonCount }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    );
  }
  if (query.error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-danger-soft px-4 py-3"
      >
        <span className="text-sm text-danger">
          {errorMessage(query.error, "Free times didn't load.")}
        </span>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="h-11 rounded-[var(--radius-control)] border border-border-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-mute"
        >
          Try again
        </button>
      </div>
    );
  }
  if (slots.length === 0) return <>{empty}</>;

  const labels = slots.map((s) => slotTime(s.start, timezone, locale));
  // A repeated wall time (clocks going back) keeps the server's offset label.
  const shown = labels.map((l, i) =>
    labels.indexOf(l) !== labels.lastIndexOf(l) ? slots[i]!.displayTime : l,
  );
  const anySelected = slots.some((s) => s.start === selectedStart);

  return (
    <RadioGroup
      id={id}
      label={label ?? `Free times, ${spokenDay(args.date, locale)}`}
      layout="grid"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={cn('grid min-w-0 gap-[var(--gap,8px)]', gridClassName)}
    >
      {slots.map((s, i) => {
        const sel = s.start === selectedStart;
        return (
          // biome-ignore lint/a11y/useSemanticElements: see RadioGroup
          <button
            key={s.start}
            type="button"
            role="radio"
            aria-checked={sel}
            tabIndex={sel || (!anySelected && i === 0) ? 0 : -1}
            data-slot={s.start}
            onClick={() => onSelect(s)}
            className={cn(
              'relative flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-2 font-display text-base font-medium tabular-nums transition-colors',
              sel
                ? 'border-accent bg-accent text-accent-fg'
                : invalid
                  ? 'border-danger bg-surface text-ink hover:bg-surface-mute'
                  : 'border-border-strong bg-surface text-ink hover:bg-surface-mute',
            )}
          >
            {sel ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
            {shown[i]}
          </button>
        );
      })}
    </RadioGroup>
  );
}
