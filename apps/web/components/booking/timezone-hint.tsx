'use client';

import { formatZone, zoneDiffers } from '@udyamflow/tokens';
import { useEffect, useState } from 'react';

/**
 * "Times are in India time." — shown only when the visitor's zone differs
 * from the location's. Read after mount so the server and first client
 * render match.
 */
export function TimezoneHint({
  timezone,
  locale,
  className,
}: {
  timezone: string;
  locale?: string;
  className?: string;
}) {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => {
    setZone(zoneDiffers(timezone) ? formatZone(timezone, new Date(), { locale }) : null);
  }, [timezone, locale]);
  if (!zone) return null;
  return <p className={`m-0 text-sm text-ink-mute ${className ?? ''}`}>Times are in {zone}.</p>;
}
