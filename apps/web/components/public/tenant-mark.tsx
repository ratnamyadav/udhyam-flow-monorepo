import type { TenantTheme } from '@udyamflow/tokens';
import { cn } from '@udyamflow/ui';

// The tenant's logo (uploaded image) or letter badge on their accent.
// Reads the tenant CSS vars, so it must sit inside a themed root.
export function TenantMark({
  theme,
  size = 40,
  className,
}: {
  theme: Pick<TenantTheme, 'logo' | 'logoUrl'>;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-control)] font-semibold',
        theme.logoUrl ? 'border border-border bg-surface' : 'bg-accent text-accent-fg',
        size >= 40 ? 'text-sm' : 'text-xs',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {theme.logoUrl ? (
        // Tenant logos live on external object storage, not local assets.
        <img src={theme.logoUrl} alt="" className="size-full object-contain" />
      ) : (
        theme.logo
      )}
    </span>
  );
}
