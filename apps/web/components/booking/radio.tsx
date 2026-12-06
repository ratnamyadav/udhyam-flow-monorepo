'use client';

import { cn } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';

// Radio-group semantics for the booking pickers (service, person, date,
// time): one tab stop per group, arrow keys move and select, Home/End jump.
// In a grid, Up/Down move to the option in the row above/below.

function options(group: HTMLElement): HTMLElement[] {
  return [...group.querySelectorAll<HTMLElement>('[role="radio"]')].filter(
    (el) => el.closest('[role="radiogroup"]') === group,
  );
}

function verticalNeighbour(items: HTMLElement[], from: HTMLElement, dir: 1 | -1) {
  const r = from.getBoundingClientRect();
  const rows = items
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => (dir === 1 ? rect.top > r.top + 4 : rect.top < r.top - 4));
  if (rows.length === 0) return null;
  const rowTop =
    dir === 1 ? Math.min(...rows.map((x) => x.rect.top)) : Math.max(...rows.map((x) => x.rect.top));
  const row = rows.filter((x) => Math.abs(x.rect.top - rowTop) < 4);
  const cx = r.left + r.width / 2;
  row.sort(
    (a, b) =>
      Math.abs(a.rect.left + a.rect.width / 2 - cx) - Math.abs(b.rect.left + b.rect.width / 2 - cx),
  );
  return row[0]?.el ?? null;
}

export function onRadioKeyDown(e: KeyboardEvent<HTMLElement>, layout: 'list' | 'grid' = 'list') {
  const group = e.currentTarget;
  const items = options(group);
  const current = items.indexOf(document.activeElement as HTMLElement);
  if (current < 0) return;
  let next: HTMLElement | null | undefined = null;
  switch (e.key) {
    case 'ArrowRight':
      next = items[(current + 1) % items.length];
      break;
    case 'ArrowLeft':
      next = items[(current - 1 + items.length) % items.length];
      break;
    case 'ArrowDown':
      next =
        layout === 'grid'
          ? verticalNeighbour(items, items[current]!, 1)
          : items[(current + 1) % items.length];
      break;
    case 'ArrowUp':
      next =
        layout === 'grid'
          ? verticalNeighbour(items, items[current]!, -1)
          : items[(current - 1 + items.length) % items.length];
      break;
    case 'Home':
      next = items[0];
      break;
    case 'End':
      next = items[items.length - 1];
      break;
    default:
      return;
  }
  e.preventDefault();
  if (next && next !== items[current]) {
    next.focus();
    next.click();
  }
}

export function RadioGroup({
  labelledBy,
  label,
  layout = 'list',
  className,
  style,
  children,
  ...rest
}: {
  labelledBy?: string;
  label?: string;
  layout?: 'list' | 'grid';
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  id?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      onKeyDown={(e) => onRadioKeyDown(e, layout)}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
}

/** Small check badge for a selected option (state never by colour alone). */
export function CheckMark({ on, className }: { on: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-5 shrink-0 place-items-center rounded-full border transition-colors',
        on ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong bg-surface',
        className,
      )}
    >
      {on ? <Check className="size-3.5" strokeWidth={3} /> : null}
    </span>
  );
}

/**
 * A picker card (location, person, service): bordered, ≥44px tall, tenant
 * radius, accent edge + tint + check when selected.
 */
export function RadioCard({
  checked,
  tabbable,
  onSelect,
  className,
  children,
  label,
}: {
  checked: boolean;
  /** The group's single tab stop: the checked option, else the first. */
  tabbable: boolean;
  onSelect: () => void;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: see RadioGroup
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={label}
      tabIndex={tabbable ? 0 : -1}
      onClick={onSelect}
      className={cn(
        'flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[var(--radius-control)] border text-left transition-colors',
        checked
          ? 'border-accent bg-accent-soft shadow-[inset_0_0_0_1px_var(--accent)]'
          : 'border-border-strong bg-surface hover:bg-surface-mute',
        className,
      )}
      style={{ padding: 'calc(var(--pad, 14px) - 4px) var(--pad, 14px)' }}
    >
      <span className="min-w-0 flex-1 break-words">{children}</span>
      <CheckMark on={checked} />
    </button>
  );
}
