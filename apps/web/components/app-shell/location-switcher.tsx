'use client';

import { cn, Menu, type MenuItem } from '@udyamflow/ui';
import { ChevronDown, MapPin } from 'lucide-react';
import { useActiveLocation } from './location-context';

// Which location the app is showing. Hidden for single-location businesses.
export function LocationSwitcher({ variant }: { variant: 'rail' | 'bar' }) {
  const { locations, selectedId, location, setSelected } = useActiveLocation();
  if (locations.length < 2) return null;
  const label = selectedId === 'all' ? 'All locations' : (location?.name ?? 'Location');
  const items: MenuItem[] = [
    { heading: 'Show bookings at' },
    ...locations.map<MenuItem>((l) => ({
      label: l.name,
      current: selectedId === l.id,
      onSelect: () => setSelected(l.id),
    })),
    { separator: true },
    {
      label: 'All locations',
      current: selectedId === 'all',
      onSelect: () => setSelected('all'),
    },
  ];
  return (
    <Menu
      label={`Location: ${label}. Change location`}
      align={variant === 'rail' ? 'start' : 'end'}
      items={items}
      className={cn(variant === 'rail' && 'w-full')}
      triggerClassName={cn(
        'flex min-w-0 items-center gap-2 rounded-[var(--radius-control)] text-left text-sm text-ink hover:bg-surface-mute',
        variant === 'rail'
          ? 'h-10 w-full border border-border px-3'
          : 'h-11 max-w-[38vw] px-2 text-ink-mute',
      )}
      trigger={
        <>
          <MapPin aria-hidden className="size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-soft" />
        </>
      }
    />
  );
}
