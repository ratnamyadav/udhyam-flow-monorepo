'use client';

import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { cn } from '../cn';

export type MenuItem =
  | {
      label: ReactNode;
      onSelect?: () => void;
      href?: string;
      icon?: ReactNode;
      tone?: 'danger';
      disabled?: boolean;
      current?: boolean;
      /** Rendered instead of a plain <a> for client-side links (e.g. next/link). */
      render?: (props: {
        className: string;
        role: 'menuitem';
        tabIndex: -1;
        ref: (el: HTMLElement | null) => void;
        onClick: () => void;
        children: ReactNode;
      }) => ReactNode;
    }
  | { separator: true }
  | { heading: ReactNode };

/**
 * Button + popup menu with real menu semantics: arrow keys / Home / End move,
 * Esc and outside clicks close and return focus to the button, typing a
 * letter jumps. Use for row actions ("More"), account and workspace menus.
 */
export function Menu({
  trigger,
  label,
  items,
  align = 'end',
  className,
  triggerClassName,
}: {
  /** Content of the trigger button. */
  trigger: ReactNode;
  /** Accessible name when the trigger is icon-only. */
  label?: string;
  items: MenuItem[];
  align?: 'start' | 'end';
  className?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const itemEls = useRef<(HTMLElement | null)[]>([]);
  const id = useId();

  const focusAt = useCallback((n: number) => {
    const list = itemEls.current.filter(Boolean) as HTMLElement[];
    if (!list.length) return;
    list[(n + list.length) % list.length]?.focus();
  }, []);

  const close = useCallback((restore = true) => {
    setOpen(false);
    if (restore) btn.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target))
        close(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, close]);

  const onMenuKey = (e: KeyboardEvent) => {
    const list = itemEls.current.filter(Boolean) as HTMLElement[];
    const cur = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusAt(cur + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusAt(cur - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusAt(list.length - 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      const k = e.key.toLowerCase();
      const start = cur + 1;
      for (let j = 0; j < list.length; j++) {
        const el = list[(start + j) % list.length];
        if (el?.textContent?.trim().toLowerCase().startsWith(k)) {
          el.focus();
          break;
        }
      }
    }
  };

  itemEls.current = [];
  let slot = 0;
  return (
    <div ref={root} className={cn('relative inline-block', className)}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={(e) => {
          const next = !open;
          setOpen(next);
          // Keyboard activation (detail 0) moves focus into the menu.
          if (next && e.detail === 0) requestAnimationFrame(() => focusAt(0));
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => focusAt(e.key === 'ArrowDown' ? 0 : -1));
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={id}
          role="menu"
          onKeyDown={onMenuKey}
          className={cn(
            'absolute top-full z-40 mt-1.5 min-w-[200px] animate-pop-in rounded-[var(--radius-container)] border border-border bg-surface p-1.5 shadow-pop',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((it, i) => {
            if ('separator' in it) return <hr key={`s${i}`} className="my-1.5 border-border" />;
            if ('heading' in it)
              return (
                <div key={`h${i}`} className="px-3 pb-1 pt-2 text-xs text-ink-soft">
                  {it.heading}
                </div>
              );
            const index = it.disabled ? -1 : slot++;
            const setRef = (el: HTMLElement | null) => {
              if (index >= 0) itemEls.current[index] = el;
            };
            const cls = cn(
              'flex min-h-10 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-left text-sm outline-none',
              'hover:bg-surface-mute focus:bg-surface-mute [&_svg]:size-4 [&_svg]:shrink-0',
              it.tone === 'danger'
                ? 'text-danger'
                : it.current
                  ? 'font-medium text-ink'
                  : 'text-ink-mute',
              it.disabled && 'pointer-events-none opacity-50',
            );
            const onClick = () => {
              it.onSelect?.();
              close(!it.href && !it.render);
            };
            const content = (
              <>
                {it.icon}
                <span className="flex-1">{it.label}</span>
                {it.current ? (
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" />
                ) : null}
              </>
            );
            if (it.render)
              return (
                <div key={i} role="none">
                  {it.render({
                    className: cls,
                    role: 'menuitem',
                    tabIndex: -1,
                    ref: setRef,
                    onClick,
                    children: content,
                  })}
                </div>
              );
            if (it.href)
              return (
                <a
                  key={i}
                  ref={setRef}
                  href={it.href}
                  role="menuitem"
                  tabIndex={-1}
                  aria-current={it.current ? 'page' : undefined}
                  className={cls}
                  onClick={onClick}
                >
                  {content}
                </a>
              );
            return (
              <button
                key={i}
                ref={setRef}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={it.disabled}
                className={cls}
                onClick={onClick}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
