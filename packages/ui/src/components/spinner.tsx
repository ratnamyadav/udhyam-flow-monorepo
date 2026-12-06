import { cn } from '../cn';

const base =
  'inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent';

export function Spinner({ className, label }: { className?: string; label?: string }) {
  if (label) return <span role="status" aria-label={label} className={cn(base, className)} />;
  return <span aria-hidden className={cn(base, className)} />;
}
