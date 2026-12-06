'use client';

import { useConfirm } from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

type GuardCopy = { title?: string; body?: string; confirmLabel?: string; cancelLabel?: string };

const DEFAULTS: Required<GuardCopy> = {
  title: 'Leave without saving?',
  body: "Your changes on this page haven't been saved.",
  confirmLabel: 'Leave without saving',
  cancelLabel: 'Keep editing',
};

/**
 * For a Dialog with a half-filled form: pass the result as `canClose`. It
 * keeps the dialog open and asks first; confirming calls `onClose`.
 */
export function useDialogGuard(dirty: boolean, onClose: () => void, copy: GuardCopy = {}) {
  const confirm = useConfirm();
  // biome-ignore lint/correctness/useExhaustiveDependencies: copy is static per call site
  return useCallback(() => {
    if (!dirty) return true;
    void confirm({ ...DEFAULTS, ...copy, tone: 'danger' }).then((ok) => {
      if (ok) onClose();
    });
    return false;
  }, [dirty, onClose, confirm]);
}

/**
 * For a page with unsaved edits: warns on tab close / reload, and asks
 * before in-app links navigate away (Next's client navigation never fires
 * beforeunload).
 */
export function usePageGuard(dirty: boolean, copy: GuardCopy = {}) {
  const confirm = useConfirm();
  const router = useRouter();
  const copyRef = useRef(copy);
  copyRef.current = copy;

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.origin !== window.location.origin) return;
      if (a.pathname === window.location.pathname && a.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      const href = a.pathname + a.search + a.hash;
      void confirm({ ...DEFAULTS, ...copyRef.current, tone: 'danger' }).then((ok) => {
        if (ok) router.push(href);
      });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, confirm, router]);
}
