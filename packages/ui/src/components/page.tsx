import type { ReactNode } from 'react';
import { cn } from '../cn';

/** Content column for app pages. */
export function Page({
  className,
  children,
  width = 'default',
}: {
  className?: string;
  children: ReactNode;
  width?: 'default' | 'narrow' | 'wide';
}) {
  return (
    <div
      className={cn(
        'mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 lg:px-10',
        width === 'narrow'
          ? 'max-w-[760px]'
          : width === 'wide'
            ? 'max-w-[1440px]'
            : 'max-w-[1200px]',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Page title with an optional one-line description and actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  back,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** A link back to the parent page (rendered above the title). */
  back?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:mb-8',
        className,
      )}
    >
      <div className="min-w-0 max-w-[68ch]">
        {back ? <div className="mb-2 text-sm text-ink-mute">{back}</div> : null}
        <h1 className="font-display text-2xl font-semibold leading-tight tracking-[-0.01em] text-ink sm:text-[32px]">
          {title}
        </h1>
        {description ? <p className="mt-1.5 text-base text-ink-mute">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** A titled group within a page (settings sections, side panels). */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={cn('space-y-4', className)}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={id ? `${id}-title` : undefined}
            className="font-display text-lg font-semibold text-ink"
          >
            {title}
          </h2>
          {description ? (
            <p className="mt-0.5 max-w-[68ch] text-sm text-ink-mute">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
