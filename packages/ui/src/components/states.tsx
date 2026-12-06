import type { ReactNode } from 'react';
import { cn } from '../cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-[var(--radius-control)] bg-surface-mute', className)}
    />
  );
}

/** Placeholder rows for a list while it loads. Announces "Loading" once. */
export function SkeletonList({
  rows = 4,
  className,
  label = 'Loading',
}: {
  rows?: number;
  className?: string;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className={cn('divide-y divide-border', className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 sm:block" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/**
 * Empty screen as an invitation to act: say what's missing and offer the
 * next step.
 */
export function EmptyState({
  title,
  body,
  action,
  icon,
  className,
}: {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-3 px-5 py-10 sm:items-center sm:text-center',
        className,
      )}
    >
      {icon ? (
        <div className="grid size-11 place-items-center rounded-full bg-surface-mute text-ink-mute [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <div className="max-w-[46ch]">
        <p className="font-display text-lg font-semibold text-ink">{title}</p>
        {body ? <p className="mt-1 text-sm text-ink-mute">{body}</p> : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

/** A query failed: what happened and a way to try again. */
export function QueryError({
  message,
  onRetry,
  retrying,
  className,
  title = "This didn't load",
}: {
  message?: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
  title?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-danger-soft px-4 py-3',
        className,
      )}
    >
      <div className="min-w-0 text-sm">
        <p className="font-medium text-danger">{title}</p>
        {message ? <p className="mt-0.5 text-ink-mute">{message}</p> : null}
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="h-9 shrink-0 rounded-[var(--radius-control)] pointer-coarse:h-11 border border-border-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-mute disabled:opacity-60"
        >
          {retrying ? 'Trying…' : 'Try again'}
        </button>
      ) : null}
    </div>
  );
}

/** Admin-only notice for members, in place of forms they can't use. */
export function Notice({
  tone = 'neutral',
  title,
  children,
  action,
  className,
}: {
  tone?: 'neutral' | 'warning' | 'success' | 'danger';
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const toneCls = {
    neutral: 'bg-surface-mute border-border',
    warning: 'bg-warning-soft border-transparent',
    success: 'bg-success-soft border-transparent',
    danger: 'bg-danger-soft border-transparent',
  }[tone];
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-control)] border px-4 py-3 text-sm',
        toneCls,
        className,
      )}
    >
      <div className="min-w-0">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? <div className={cn('text-ink-mute', title && 'mt-0.5')}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
