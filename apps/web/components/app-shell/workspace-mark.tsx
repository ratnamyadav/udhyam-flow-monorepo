import { cn } from '@udyamflow/ui';

// A workspace's logo: the uploaded image, or its letters on its accent.
// Colours come from the tenant's own saved accent (data, not a hard-coded
// palette); the active workspace passes none and uses the --accent vars.
export function WorkspaceMark({
  logoUrl,
  text,
  accent,
  accentFg,
  className,
}: {
  logoUrl?: string | null;
  text: string;
  accent?: string;
  accentFg?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-control)] font-display text-xs font-semibold',
        !accent && 'bg-accent text-accent-fg',
        className,
      )}
      style={accent ? { background: accent, color: accentFg } : undefined}
    >
      {logoUrl ? (
        // Tenant logos are external storage URLs, not local assets.
        <img src={logoUrl} alt="" className="size-full bg-surface object-contain" />
      ) : (
        text.slice(0, 3)
      )}
    </span>
  );
}

export function initialsOf(nameOrEmail: string) {
  return (
    nameOrEmail
      .split(/[\s@.]+/)
      .map((s) => s[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}
