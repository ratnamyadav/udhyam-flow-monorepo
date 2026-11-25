'use client';

import { type ReactNode, useEffect, useRef } from 'react';

// Accessible modal on the native <dialog> element: focus is trapped, Esc
// closes it, and the page behind is inert.
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        // Click on the backdrop (the dialog element itself) closes it.
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="modal-title"
      className="m-auto w-[min(560px,calc(100vw-32px))] max-h-[calc(100vh-48px)] rounded-xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      {open ? (
        <div className="flex max-h-[calc(100vh-48px)] flex-col">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 id="modal-title" className="text-[16px] font-medium">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-[20px] leading-none text-ink-mute hover:text-ink"
            >
              ×
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
