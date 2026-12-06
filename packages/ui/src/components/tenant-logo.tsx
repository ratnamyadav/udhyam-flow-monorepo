import { cn } from '../cn';

/** A tenant's initials in their accent, with their name in their display font. */
export function TenantLogo({
  text,
  name,
  className,
  showName = true,
}: {
  text: string;
  name?: string;
  className?: string;
  showName?: boolean;
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div
        aria-hidden={showName && !!name ? true : undefined}
        className="grid size-8 place-items-center bg-accent text-xs font-semibold text-accent-fg"
        style={{ borderRadius: 'calc(var(--radius) - 2px)' }}
      >
        {text}
      </div>
      {showName && name ? (
        <span
          className="text-base font-semibold text-ink"
          style={{ fontFamily: 'var(--tenant-font-display)' }}
        >
          {name}
        </span>
      ) : null}
    </div>
  );
}
