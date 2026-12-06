'use client';

import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { Button } from './button';
import { Dialog } from './dialog';

export type ConfirmOptions = {
  title: ReactNode;
  body?: ReactNode;
  /** Verb that says what happens: "Cancel booking", "Remove Dr Shah". */
  confirmLabel: string;
  /** What keeping things as they are is called: "Keep booking". Default "Go back". */
  cancelLabel?: string;
  tone?: 'danger' | 'default';
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };
const Ctx = createContext<((o: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const resolved = useRef(false);

  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolved.current = false;
        setPending({ ...o, resolve });
      }),
    [],
  );

  const finish = (ok: boolean) => {
    if (!pending || resolved.current) return;
    resolved.current = true;
    pending.resolve(ok);
    setPending(null);
  };

  return (
    <Ctx.Provider value={confirm}>
      {children}
      <Dialog
        open={!!pending}
        onClose={() => finish(false)}
        title={pending?.title ?? ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => finish(false)}>
              {pending?.cancelLabel ?? 'Go back'}
            </Button>
            <Button
              variant={pending?.tone === 'danger' ? 'danger' : 'primary'}
              onClick={() => finish(true)}
              autoFocus
            >
              {pending?.confirmLabel}
            </Button>
          </>
        }
      >
        {pending?.body ? <div className="text-sm text-ink-mute">{pending.body}</div> : null}
      </Dialog>
    </Ctx.Provider>
  );
}

/**
 * Promise-based confirmation, replacing window.confirm:
 *   if (!(await confirm({ title: 'Cancel this booking?', confirmLabel: 'Cancel booking', cancelLabel: 'Keep booking', tone: 'danger' }))) return;
 */
export function useConfirm() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useConfirm needs <UIProvider> (or <ConfirmProvider>) above it');
  return c;
}
