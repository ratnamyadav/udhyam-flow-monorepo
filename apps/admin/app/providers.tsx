'use client';

import { UIProvider } from '@udyamflow/ui';
import type { ReactNode } from 'react';

// Toasts and confirm dialogs for every page.
export function Providers({ children }: { children: ReactNode }) {
  return <UIProvider>{children}</UIProvider>;
}
