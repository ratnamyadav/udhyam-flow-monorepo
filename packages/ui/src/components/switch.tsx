'use client';

import { type ReactNode, useId } from 'react';
import { cn } from '../cn';

/** On/off setting that applies immediately. Label and description are clickable. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  pending,
  className,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  /** The change is saving: blocks repeat toggles and says so to screen readers. */
  pending?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        {description ? (
          <p id={`${id}-d`} className="mt-0.5 text-sm text-ink-mute">
            {description}
          </p>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-d` : undefined}
        aria-busy={pending || undefined}
        disabled={disabled}
        onClick={() => {
          if (!pending) onCheckedChange(!checked);
        }}
        className={cn(
          // The ::before pads the hit area to 44px without changing the look.
          "relative mt-0.5 inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-[var(--duration-fast)] before:absolute before:-inset-2.5 before:content-[''] disabled:opacity-50",
          checked ? 'border-ink bg-ink' : 'border-border-strong bg-surface-mute',
          pending && 'cursor-progress opacity-70',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'block size-[18px] rounded-full bg-surface shadow-sm transition-transform duration-[var(--duration-fast)]',
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
          )}
        />
      </button>
    </div>
  );
}

/** Checkbox with label, for choices inside a form. */
export function Checkbox({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  className,
  name,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
  name?: string;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <input
        type="checkbox"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onCheckedChange(e.target.checked)}
        className="mt-0.5 size-5 shrink-0 cursor-pointer rounded-[5px] border-border-strong accent-[var(--color-ink)]"
      />
      <span className="min-w-0">
        <span className="block text-sm text-ink">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-sm text-ink-mute">{description}</span>
        ) : null}
      </span>
    </label>
  );
}
