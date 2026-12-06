import { designColors } from '@udyamflow/tokens';

// LogoMark drawn for next/og (no CSS variables there): a marigold page with
// an indigo booked slot across it.
const c = designColors.light;

export function OgLogoMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="UdyamFlow">
      <rect x="2" y="2" width="28" height="28" rx="8" fill={c.brand} />
      <path d="M9 10h14" stroke={c.onBrand} strokeWidth="2" strokeLinecap="round" opacity=".35" />
      <rect x="7" y="14" width="18" height="6" rx="2.5" fill={c.onBrand} />
      <path d="M9 24h9" stroke={c.onBrand} strokeWidth="2" strokeLinecap="round" opacity=".35" />
    </svg>
  );
}
