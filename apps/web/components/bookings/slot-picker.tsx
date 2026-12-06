'use client';

import { formatTime } from '@udyamflow/tokens';
import { cn, Skeleton } from '@udyamflow/ui';
import { type KeyboardEvent, useRef } from 'react';

export type Slot = { start: string; end: string; displayTime?: string };

/**
 * Free times as a radio group: one tab stop, arrow keys move and choose,
 * 44px targets. Times are shown in the location's timezone.
 */
export function SlotPicker({
  slots,
  value,
  onChange,
  timeZone,
  loading,
  label,
  invalid,
  describedBy,
  now,
}: {
  slots: Slot[];
  value: string | null;
  onChange: (slot: Slot) => void;
  timeZone: string;
  loading?: boolean;
  label: string;
  invalid?: boolean;
  describedBy?: string;
  /** Slots starting before this are marked as already started. */
  now?: Date;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  if (loading) {
    return (
      <div role="status" aria-label="Loading free times" className="flex flex-wrap gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-[84px]" />
        ))}
      </div>
    );
  }
  const current = slots.findIndex((s) => s.start === value);
  const focusIndex = current >= 0 ? current : 0;

  const onKeyDown = (e: KeyboardEvent) => {
    const i = current >= 0 ? current : -1;
    let n = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = Math.min(slots.length - 1, i + 1);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = Math.max(0, i - 1);
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = slots.length - 1;
    if (n < 0) return;
    e.preventDefault();
    const s = slots[n];
    if (!s) return;
    onChange(s);
    refs.current[n]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onKeyDown={onKeyDown}
      className="flex flex-wrap gap-2"
    >
      {slots.map((s, i) => {
        const on = s.start === value;
        const started = !!now && new Date(s.start) < now;
        return (
          // biome-ignore lint/a11y/useSemanticElements: styled radio with roving focus
          <button
            key={s.start}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === focusIndex ? 0 : -1}
            onClick={() => onChange(s)}
            className={cn(
              'flex h-11 min-w-[84px] flex-col items-center justify-center rounded-[var(--radius-control)] border px-3 font-display text-sm font-semibold tabular-nums transition-colors',
              on
                ? 'border-ink bg-ink text-surface'
                : 'border-border-strong bg-surface text-ink hover:bg-surface-mute',
              invalid && !on && 'border-danger',
            )}
          >
            {formatTime(s.start, timeZone)}
            {started ? (
              <span className={cn('font-sans text-xs font-normal', on ? '' : 'text-ink-soft')}>
                Started
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
