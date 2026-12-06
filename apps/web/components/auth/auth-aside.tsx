'use client';

import { DayGrid, type DayGridBlock, useNow } from '@udyamflow/ui';
import { useEffect, useMemo, useState } from 'react';

// A few hours of an example appointment book around the current time, so the
// marigold "now" line is always on screen. Shown beside the sign-in form.

const TZ = 'Asia/Kolkata';
const COLUMNS = [
  { id: 'a', name: 'Dr Neha Kulkarni' },
  { id: 'b', name: 'Dr Aditya Shah' },
];
// [column, minutes from the top of the first hour, length, customer, service, status]
const PLAN: Array<[string, number, number, string, string, string?]> = [
  ['a', 0, 45, 'Meera Joshi', 'First assessment'],
  ['a', 60, 30, 'Rohan Deshpande', 'Follow-up session'],
  ['a', 120, 30, 'Sana Shaikh', 'Follow-up session', 'pending_payment'],
  ['b', 30, 30, 'Arjun Patil', 'Follow-up session'],
  ['b', 90, 45, 'Kavita Iyer', 'First assessment'],
];

export function AuthAside() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const now = useNow();

  const { blocks, hours } = useMemo(() => {
    const istMinutes = Math.floor(((now.getTime() + 330 * 60_000) % 86_400_000) / 60_000);
    const firstHour = Math.min(Math.max(Math.floor(istMinutes / 60) - 1, 0), 21);
    const top = now.getTime() - (istMinutes - firstHour * 60) * 60_000;
    const out: DayGridBlock[] = PLAN.map(([col, at, len, title, detail, status], i) => {
      const start = new Date(top + at * 60_000);
      const end = new Date(start.getTime() + len * 60_000);
      return {
        id: String(i),
        columnId: col,
        start,
        end,
        title,
        detail,
        status: end.getTime() <= now.getTime() ? 'completed' : (status ?? 'confirmed'),
      };
    });
    return { blocks: out, hours: [firstHour, firstHour + 3] as [number, number] };
  }, [now]);

  return (
    <div className="w-full max-w-md">
      {mounted ? (
        <DayGrid
          label="Example appointment book"
          columns={COLUMNS}
          blocks={blocks}
          timeZone={TZ}
          hours={hours}
          now={now}
          hourHeight={56}
        />
      ) : (
        <div
          aria-hidden
          className="h-[216px] rounded-[var(--radius-container)] border border-border bg-bg"
        />
      )}
      <p className="mt-2 text-sm text-ink-soft">An example clinic's morning in UdyamFlow.</p>
    </div>
  );
}
