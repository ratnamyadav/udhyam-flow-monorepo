'use client';

import type { ReactNode } from 'react';
import { ConfirmProvider } from './confirm';
import { ToastProvider } from './toast';

/** Mount once near the root: toasts + confirm dialogs. */
export function UIProvider({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}
