import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, type StatusTone } from '@udyamflow/tokens';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../cn';

const TONE: Record<StatusTone, string> = {
  neutral: 'bg-surface-mute text-ink-mute border-border',
  success: 'bg-success-soft text-success border-transparent',
  warning: 'bg-warning-soft text-warning border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  info: 'bg-surface text-ink border-border-strong',
  brand: 'bg-brand-soft text-ink border-transparent',
};

export function Badge({
  tone = 'neutral',
  dot,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: StatusTone; dot?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium',
        TONE[tone],
        className,
      )}
      {...props}
    >
      {dot ? <span aria-hidden className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** A booking status in words with a tone that works in light and dark. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge tone={BOOKING_STATUS_TONE[status] ?? 'neutral'} dot className={className}>
      {BOOKING_STATUS_LABEL[status] ?? status.replace(/_/g, ' ')}
    </Badge>
  );
}
