import { cn } from '../cn';

/**
 * UdyamFlow mark: a marigold page with an indigo booked slot across it — an
 * appointment-book page in one shape.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative; the wordmark or the link carries the name
    <svg viewBox="0 0 32 32" aria-hidden className={cn('size-7', className)}>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="var(--color-brand)" />
      <path
        d="M9 10h14"
        stroke="var(--color-on-brand)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".35"
      />
      <rect x="7" y="14" width="18" height="6" rx="2.5" fill="var(--color-on-brand)" />
      <path
        d="M9 24h9"
        stroke="var(--color-on-brand)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".35"
      />
    </svg>
  );
}

export function Logo({ className, mark = false }: { className?: string; mark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      {!mark && (
        <span className="font-display text-lg font-semibold tracking-[-0.01em] text-ink [font-stretch:112%]">
          UdyamFlow
        </span>
      )}
    </span>
  );
}
