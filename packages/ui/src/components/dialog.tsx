'use client';

import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { cn } from '../cn';

type DialogProps = {
  open: boolean;
  /** Called on Esc, backdrop click and the close button. Return false from
   *  `canClose` to keep it open (e.g. unsaved changes). */
  onClose: () => void;
  canClose?: () => boolean;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** 'drawer' slides in from the right edge (full-height on desktop, full-screen on phones). */
  variant?: 'dialog' | 'drawer';
  className?: string;
};

const SIZE = { sm: 'sm:w-[420px]', md: 'sm:w-[560px]', lg: 'sm:w-[760px]' };

/**
 * Native <dialog>: focus is trapped, the page behind is inert, focus returns
 * to the opener on close. On phones a dialog becomes a bottom sheet.
 */
export function Dialog({
  open,
  onClose,
  canClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  variant = 'dialog',
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
    }
    if (!open && d.open) {
      d.close();
      if (opener.current instanceof HTMLElement) opener.current.focus();
    }
  }, [open]);

  const requestClose = () => {
    if (canClose && !canClose()) return;
    onClose();
  };

  const drawer = variant === 'drawer';
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) requestClose();
      }}
      className={cn(
        'max-h-none max-w-none border-border bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/45 backdrop:animate-fade-in',
        drawer
          ? 'm-0 ml-auto h-dvh w-full border-l sm:w-[min(520px,100vw)] open:animate-sheet-in'
          : cn(
              'mx-auto mb-0 mt-auto w-full rounded-t-[var(--radius-container)] border sm:m-auto sm:rounded-[var(--radius-container)] open:animate-pop-in',
              SIZE[size],
            ),
        className,
      )}
    >
      {open ? (
        <div
          className={cn(
            'flex flex-col',
            drawer ? 'h-dvh' : 'max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-64px)]',
          )}
        >
          <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-xl font-semibold leading-tight">
                {title}
              </h2>
              {description ? (
                <p id={descId} className="mt-1 text-sm text-ink-mute">
                  {description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close"
              className="-mr-2 grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-mute hover:bg-surface-mute hover:text-ink"
            >
              <X className="size-5" />
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? (
            <footer className="flex flex-wrap-reverse items-center justify-end gap-2 border-t border-border px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
              {footer}
            </footer>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
