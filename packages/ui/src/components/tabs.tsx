'use client';

import { type KeyboardEvent, type ReactNode, useRef } from 'react';
import { cn } from '../cn';

export type TabOption<T extends string> = { value: T; label: ReactNode; count?: number };

function useRoving<T extends string>(options: TabOption<T>[], value: T, onChange: (v: T) => void) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent) => {
    const i = options.findIndex((o) => o.value === value);
    let n = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % options.length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + options.length) % options.length;
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = options.length - 1;
    if (n < 0) return;
    e.preventDefault();
    const next = options[n];
    if (!next) return;
    onChange(next.value);
    refs.current[n]?.focus();
  };
  return { refs, onKeyDown };
}

/**
 * Underlined view tabs ("Upcoming / Past / All"). Filters a view in place,
 * so it's a radio-like tablist with arrow-key movement.
 */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: TabOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const { refs, onKeyDown } = useRoving(options, value, onChange);
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]',
        className,
      )}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              '-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm transition-colors',
              active
                ? 'border-ink font-semibold text-ink'
                : 'border-transparent text-ink-mute hover:text-ink',
            )}
          >
            {o.label}
            {o.count !== undefined ? (
              <span className="rounded-full bg-surface-mute px-1.5 text-xs tabular-nums text-ink-mute">
                {o.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Compact segmented choice (Day / Week, ₹ / $). A radio group. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  size = 'md',
}: {
  options: TabOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  size?: 'sm' | 'md';
}) {
  const { refs, onKeyDown } = useRoving(options, value, onChange);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'inline-flex rounded-[var(--radius-control)] border border-border bg-surface-mute p-0.5',
        className,
      )}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          // biome-ignore lint/a11y/useSemanticElements: styled segmented control with roving focus
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'rounded-[calc(var(--radius-control)-2px)] px-3 text-sm transition-colors',
              size === 'sm' ? 'h-8' : 'h-9',
              'pointer-coarse:h-11',
              active
                ? 'bg-surface font-semibold text-ink shadow-sm'
                : 'text-ink-mute hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
