'use client';

import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { cn } from '../cn';

type Tone = 'success' | 'error' | 'info';
type Toast = {
  id: number;
  tone: Tone;
  message: ReactNode;
  action?: { label: string; onClick: () => void };
};
type Opts = { action?: Toast['action']; duration?: number };
type Api = {
  success: (m: ReactNode, o?: Opts) => void;
  error: (m: ReactNode, o?: Opts) => void;
  info: (m: ReactNode, o?: Opts) => void;
  dismiss: (id: number) => void;
};

const Ctx = createContext<Api | null>(null);
const ICON = { success: CircleCheck, error: CircleAlert, info: Info };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    (tone: Tone, message: ReactNode, o: Opts = {}) => {
      const id = ++seq.current;
      setToasts((t) => [...t.slice(-2), { id, tone, message, action: o.action }]);
      const ms = o.duration ?? (o.action ? 8000 : tone === 'error' ? 7000 : 4000);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), ms),
      );
    },
    [dismiss],
  );

  const api = useMemo<Api>(
    () => ({
      success: (m, o) => push('success', m, o),
      error: (m, o) => push('error', m, o),
      info: (m, o) => push('info', m, o),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <section
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:items-end"
      >
        {toasts.map((t) => {
          const Icon = ICON[t.tone];
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto flex w-full max-w-[420px] animate-toast-in items-start gap-3 rounded-[var(--radius-container)] bg-ink px-4 py-3 text-sm text-surface shadow-pop"
            >
              <Icon
                aria-hidden
                className={cn(
                  'mt-0.5 size-4 shrink-0',
                  t.tone === 'success' && 'text-on-ink-success',
                  t.tone === 'error' && 'text-on-ink-danger',
                  t.tone === 'info' && 'text-brand',
                )}
              />
              <div className="min-w-0 flex-1 leading-snug">{t.message}</div>
              {t.action ? (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    dismiss(t.id);
                  }}
                  className="shrink-0 font-semibold text-brand underline-offset-4 hover:underline"
                >
                  {t.action.label}
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => dismiss(t.id)}
                className="-m-1 grid size-7 shrink-0 place-items-center rounded-md text-surface/70 hover:text-surface"
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </section>
    </Ctx.Provider>
  );
}

/** toast.success('Saved'), toast.error(message), toast.success('Marked complete', { action: { label: 'Undo', onClick } }) */
export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast needs <UIProvider> (or <ToastProvider>) above it');
  return c;
}
