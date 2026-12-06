'use client';

import { formatZone } from '@udyamflow/tokens';
import { Select } from '@udyamflow/ui';
import { useEffect, useState } from 'react';
import { browserTimezone, COMMON_TIMEZONES } from '@/lib/timezones';

type Group = { label: string; zones: Array<{ id: string; label: string }> };

const REGION_NAMES: Record<string, string> = {
  Asia: 'Asia',
  Europe: 'Europe',
  America: 'Americas',
  Africa: 'Africa',
  Australia: 'Australia',
  Pacific: 'Pacific',
  Atlantic: 'Atlantic',
  Indian: 'Indian Ocean',
  Antarctica: 'Antarctica',
};

/** "Asia/Kolkata" → "Kolkata, India time". Never shows the raw id. */
export function zoneLabel(id: string): string {
  if (id === 'UTC') return 'UTC';
  const city = (id.split('/').pop() ?? id).replace(/_/g, ' ');
  return `${city}, ${formatZone(id)}`;
}

function buildGroups(extra: string): Group[] {
  const seen = new Set<string>();
  const take = (ids: readonly string[]) =>
    ids
      .filter((id) => {
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((id) => ({ id, label: zoneLabel(id) }));

  const groups: Group[] = [
    { label: 'Your timezone', zones: take([browserTimezone(), extra]) },
    { label: 'Common', zones: take(COMMON_TIMEZONES) },
  ];
  let all: string[] = [];
  try {
    all = Intl.supportedValuesOf('timeZone');
  } catch {}
  const byRegion = new Map<string, string[]>();
  for (const id of all) {
    const region = REGION_NAMES[id.split('/')[0] ?? ''];
    if (!region) continue;
    byRegion.set(region, [...(byRegion.get(region) ?? []), id]);
  }
  for (const region of Object.values(REGION_NAMES)) {
    const zones = take(byRegion.get(region) ?? []).sort((a, b) => a.label.localeCompare(b.label));
    if (zones.length) groups.push({ label: region, zones });
  }
  return groups.filter((g) => g.zones.length);
}

/**
 * Timezone picker with friendly names, grouped: the browser's zone first,
 * then common ones, then every zone by region. Built after mount so the
 * names follow the visitor's locale without a hydration mismatch.
 */
export function TimezoneSelect({
  value,
  onChange,
  name,
}: {
  value: string;
  onChange: (tz: string) => void;
  name?: string;
}) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  useEffect(
    () =>
      setGroups((g) =>
        g?.some((group) => group.zones.some((z) => z.id === value)) ? g : buildGroups(value),
      ),
    [value],
  );

  return (
    <Select name={name} value={value} onChange={(e) => onChange(e.target.value)}>
      {groups ? (
        groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </optgroup>
        ))
      ) : (
        <option value={value}>
          {value === 'UTC' ? 'UTC' : value.split('/').pop()?.replace(/_/g, ' ')}
        </option>
      )}
    </Select>
  );
}
