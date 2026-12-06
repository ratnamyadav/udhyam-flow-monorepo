import { readableTextOn } from '@udyamflow/tokens';
import type { CSSProperties } from 'react';

// Tenant accent for one subtree (a preview card), not the whole page.
// `bg-accent` reads --color-accent, which @theme resolves once at :root from
// --accent, so a subtree has to set both names.
export function accentScope(p: {
  accent: string;
  accentSoft: string;
  accentInk: string;
}): CSSProperties {
  const fg = readableTextOn(p.accent);
  return {
    '--accent': p.accent,
    '--accent-soft': p.accentSoft,
    '--accent-ink': p.accentInk,
    '--accent-fg': fg,
    '--color-accent': p.accent,
    '--color-accent-soft': p.accentSoft,
    '--color-accent-ink': p.accentInk,
    '--color-accent-fg': fg,
  } as CSSProperties;
}
