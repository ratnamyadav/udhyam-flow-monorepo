import { cn } from '@udyamflow/ui';
import { Mail, Phone } from 'lucide-react';

/** tel: link target: "+91 98765 43210" → "+919876543210". */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/**
 * How to reach the business, as tap-to-call and email links. Renders nothing
 * when the business hasn't added either, so callers can drop it in anywhere.
 */
export function BusinessContact({
  phone,
  email,
  lead = 'Questions?',
  className,
}: {
  phone?: string | null;
  email?: string | null;
  /** Short sentence before the links. */
  lead?: string;
  className?: string;
}) {
  if (!phone && !email) return null;
  const link =
    'inline-flex min-h-11 items-center gap-1.5 font-medium text-ink underline underline-offset-4';
  return (
    <p className={cn('flex flex-wrap items-center gap-x-4 text-sm text-ink-mute', className)}>
      {lead ? <span>{lead}</span> : null}
      {phone ? (
        <a href={telHref(phone)} className={link}>
          <Phone aria-hidden className="size-4 text-ink-soft" />
          Call {phone}
        </a>
      ) : null}
      {email ? (
        <a href={`mailto:${email}`} className={cn(link, 'min-w-0 break-all')}>
          <Mail aria-hidden className="size-4 shrink-0 text-ink-soft" />
          {email}
        </a>
      ) : null}
    </p>
  );
}
