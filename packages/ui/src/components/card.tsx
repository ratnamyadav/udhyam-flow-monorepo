import type { HTMLAttributes, Ref } from 'react';
import { cn } from '../cn';

type DivProps = HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> };

export function Card({ className, ref, ...props }: DivProps) {
  return (
    <div
      ref={ref}
      className={cn('rounded-[var(--radius-container)] border border-border bg-surface', className)}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  title,
  description,
  actions,
  children,
  ...props
}: Omit<DivProps, 'title'> & {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4',
        className,
      )}
      {...props}
    >
      {title || description ? (
        <div className="min-w-0">
          {title ? (
            <h2 className="font-display text-lg font-semibold leading-tight text-ink">{title}</h2>
          ) : null}
          {description ? <p className="mt-0.5 text-sm text-ink-mute">{description}</p> : null}
        </div>
      ) : null}
      {children}
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, ref, ...props }: DivProps) {
  return <div ref={ref} className={cn('p-5', className)} {...props} />;
}

export function CardFooter({ className, ref, ...props }: DivProps) {
  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3',
        className,
      )}
      {...props}
    />
  );
}
