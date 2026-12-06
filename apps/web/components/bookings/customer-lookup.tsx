'use client';

import { cn, Field, Input, Spinner } from '@udyamflow/ui';
import { UserRound } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc/react';
import { useDebounced } from '@/lib/use-debounced';

export type PickedCustomer = { id: string; name: string; phone: string; email: string };

/**
 * "Customer name" with lookup: typing searches existing customers (name,
 * phone or email); picking one fills their contact details. Anything typed
 * that isn't picked is a new customer.
 */
export function CustomerLookup({
  value,
  onChange,
  onPick,
  picked,
  error,
  inputRef,
}: {
  value: string;
  onChange: (name: string) => void;
  onPick: (c: PickedCustomer) => void;
  picked: boolean;
  error?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const q = useDebounced(value.trim(), 250);
  const search = trpc.customer.search.useQuery(
    { query: q, limit: 6, offset: 0 },
    { enabled: open && q.length >= 2 && !picked, placeholderData: (prev) => prev },
  );
  const matches = q.length >= 2 ? (search.data?.items ?? []) : [];
  const show = open && !picked && q.length >= 2 && (matches.length > 0 || search.isFetching);

  function pick(i: number) {
    const c = matches[i];
    if (!c) return;
    onPick({ id: c.id, name: c.name, phone: c.phone ?? '', email: c.email ?? '' });
    setOpen(false);
  }

  return (
    <Field
      label="Customer name"
      error={error}
      hint={
        picked
          ? 'Existing customer — their details are filled in.'
          : 'Type to find someone who has booked before.'
      }
      required
    >
      <div className="relative">
        <Input
          ref={inputRef}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={show}
          aria-controls={show ? listId : undefined}
          aria-activedescendant={show && matches[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            blurTimer.current = setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={(e) => {
            if (!show) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(matches.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter' && matches[active]) {
              e.preventDefault();
              pick(active);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setOpen(false);
            }
          }}
        />
        {show ? (
          <div
            id={listId}
            role="listbox"
            aria-label="Matching customers"
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-[var(--radius-container)] border border-border bg-surface p-1 shadow-pop"
          >
            {matches.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-ink-mute">
                <Spinner /> Looking up customers
              </div>
            ) : (
              matches.map((c, i) => (
                <div
                  key={c.id}
                  id={`${listId}-${i}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(i)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-3 py-1.5',
                    i === active && 'bg-surface-mute',
                  )}
                >
                  <UserRound aria-hidden className="size-4 shrink-0 text-ink-soft" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
                    <span className="block truncate text-xs text-ink-mute">
                      {[c.phone, c.email].filter(Boolean).join(', ') || 'No contact details'}
                    </span>
                  </span>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </Field>
  );
}
