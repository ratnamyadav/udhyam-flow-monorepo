import { cn } from '@udyamflow/ui';
import { MapPin } from 'lucide-react';
import { mapUrl } from '@/lib/map-url';
import { BusinessContact } from '../public/business-contact';
import { PoweredBy } from '../public/powered-by';

/**
 * What a customer looks for before handing over their number: where the
 * business is, what happens if plans change, and who runs the page.
 */
export function TrustFooter({
  businessName,
  address,
  phone,
  email,
  membershipsHref,
  className,
}: {
  businessName: string;
  address: string | null | undefined;
  phone?: string | null;
  email?: string | null;
  membershipsHref?: string | null;
  className?: string;
}) {
  const map = mapUrl(address);
  return (
    <footer
      className={cn('grid gap-3 border-t border-border pt-5 text-sm text-ink-mute', className)}
    >
      {address ? (
        <p className="flex items-start gap-2">
          <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 break-words">
            <span className="text-ink">{businessName}</span>, {address}
            {map ? (
              <>
                {' '}
                <a
                  href={map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-ink underline underline-offset-4"
                >
                  Open in Maps
                </a>
              </>
            ) : null}
          </span>
        </p>
      ) : null}
      <p>Need to change or cancel? Your confirmation has a link to do it.</p>
      <BusinessContact phone={phone} email={email} lead={`Questions for ${businessName}?`} />
      {membershipsHref ? (
        <p>
          Come often?{' '}
          <a href={membershipsHref} className="font-medium text-ink underline underline-offset-4">
            See memberships
          </a>
        </p>
      ) : null}
      <PoweredBy />
    </footer>
  );
}
