'use client';

import { formatZone } from '@udyamflow/tokens';
import {
  Button,
  cn,
  FormError,
  Input,
  QueryError,
  Skeleton,
  Switch,
  useToast,
} from '@udyamflow/ui';
import { Copy } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { fromHHMM, toHHMM } from '@/lib/zoned-time';

// Monday first: that's how people read a week.
const DAYS = [
  { dow: 1, name: 'Monday' },
  { dow: 2, name: 'Tuesday' },
  { dow: 3, name: 'Wednesday' },
  { dow: 4, name: 'Thursday' },
  { dow: 5, name: 'Friday' },
  { dow: 6, name: 'Saturday' },
  { dow: 0, name: 'Sunday' },
] as const;

type Day = { open: boolean; from: string; to: string };
type Week = Record<number, Day>;

const CLOSED: Day = { open: false, from: '09:00', to: '18:00' };

function weekFrom(rows: { dayOfWeek: number; openMin: number; closeMin: number }[]): Week {
  const week: Week = {};
  for (const d of DAYS) week[d.dow] = { ...CLOSED };
  for (const r of rows) {
    week[r.dayOfWeek] = {
      open: true,
      from: toHHMM(r.openMin),
      // 24:00 shows as 23:59 in a time input; it's saved back as end of day.
      to: r.closeMin >= 1440 ? '23:59' : toHHMM(r.closeMin),
    };
  }
  return week;
}

function dayError(d: Day): string | null {
  if (!d.open) return null;
  const from = fromHHMM(d.from);
  const to = fromHHMM(d.to);
  if (from === null) return 'Enter an opening time.';
  if (to === null) return 'Enter a closing time.';
  if (to <= from) return 'Closing time must be after opening time.';
  return null;
}

const sameWeek = (a: Week, b: Week) =>
  DAYS.every(({ dow }) => {
    const x = a[dow]!;
    const y = b[dow]!;
    return x.open === y.open && (!x.open || (x.from === y.from && x.to === y.to));
  });

/**
 * A team member's weekly hours, one opening per day, in the location's time
 * zone. A day with a bad time is never saved as closed: Save is blocked and
 * the row says what's wrong.
 */
export function HoursEditor({
  resourceId,
  timeZone,
  disabled,
  onDirtyChange,
}: {
  resourceId: string;
  timeZone: string;
  disabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const id = useId();
  const utils = trpc.useUtils();
  const toast = useToast();
  const query = trpc.resource.listHours.useQuery({ resourceId });
  const saved = useMemo(() => (query.data ? weekFrom(query.data) : null), [query.data]);
  const [week, setWeek] = useState<Week | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (saved) setWeek((w) => w ?? saved);
  }, [saved]);

  const dirty = !!week && !!saved && !sameWeek(week, saved);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const save = trpc.resource.setHours.useMutation({
    onSuccess: async (_r, vars) => {
      await utils.resource.listHours.invalidate({ resourceId });
      setWeek(null);
      const openDays = vars.hours.length;
      toast.success(
        openDays === 0
          ? 'Hours saved. Closed every day, so nobody can book.'
          : `Hours saved. Open ${openDays} ${openDays === 1 ? 'day' : 'days'} a week.`,
      );
    },
  });

  if (query.error) {
    return (
      <QueryError
        message={errorMessage(query.error)}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!week) {
    return (
      <div role="status" aria-label="Loading hours" className="space-y-2">
        {DAYS.map((d) => (
          <Skeleton key={d.dow} className="h-11 w-full" />
        ))}
      </div>
    );
  }

  const set = (dow: number, patch: Partial<Day>) =>
    setWeek((w) => (w ? { ...w, [dow]: { ...w[dow]!, ...patch } } : w));
  const errors = Object.fromEntries(DAYS.map((d) => [d.dow, dayError(week[d.dow]!)]));
  const hasErrors = Object.values(errors).some(Boolean);

  function copyMonday() {
    const mon = week?.[1];
    if (!mon) return;
    setWeek((w) => (w ? { ...w, 2: { ...mon }, 3: { ...mon }, 4: { ...mon }, 5: { ...mon } } : w));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!week) return;
    if (hasErrors) {
      setShowErrors(true);
      const firstBad = DAYS.find((d) => errors[d.dow]);
      if (firstBad) document.getElementById(`${id}-${firstBad.dow}-from`)?.focus();
      return;
    }
    const hours = DAYS.filter((d) => week[d.dow]!.open).map((d) => {
      const day = week[d.dow]!;
      const close = fromHHMM(day.to)!;
      return {
        dayOfWeek: d.dow,
        openMin: fromHHMM(day.from)!,
        closeMin: close === 1439 ? 1440 : close,
      };
    });
    save.mutate({ resourceId, hours });
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <p className="text-sm text-ink-mute">
        Times are in the location's time zone, {formatZone(timeZone)}.
      </p>
      <fieldset disabled={disabled} className="min-w-0 divide-y divide-border">
        <legend className="sr-only">Opening hours for each day</legend>
        {DAYS.map((d) => {
          const day = week[d.dow]!;
          const err = showErrors ? errors[d.dow] : null;
          const errId = `${id}-${d.dow}-err`;
          return (
            <div key={d.dow} className="py-2.5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[9rem_6rem_minmax(0,1fr)]">
                <span className="font-medium text-ink">{d.name}</span>
                <Switch
                  checked={day.open}
                  onCheckedChange={(open) => set(d.dow, { open })}
                  label={
                    <>
                      <span className="sr-only">{d.name}: </span>
                      {day.open ? 'Open' : 'Closed'}
                    </>
                  }
                />
                {day.open ? (
                  <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                    <Input
                      id={`${id}-${d.dow}-from`}
                      type="time"
                      step={300}
                      aria-label={`${d.name} opens at`}
                      aria-invalid={!!err || undefined}
                      aria-describedby={err ? errId : undefined}
                      value={day.from}
                      onChange={(e) => set(d.dow, { from: e.target.value })}
                      className="w-full sm:w-36"
                    />
                    <span aria-hidden className="text-ink-mute">
                      to
                    </span>
                    <Input
                      type="time"
                      step={300}
                      aria-label={`${d.name} closes at`}
                      aria-invalid={!!err || undefined}
                      aria-describedby={err ? errId : undefined}
                      value={day.to}
                      onChange={(e) => set(d.dow, { to: e.target.value })}
                      className="w-full sm:w-36"
                    />
                  </div>
                ) : (
                  <span className="hidden text-sm text-ink-soft sm:block">Not bookable</span>
                )}
              </div>
              {err ? (
                <p id={errId} className="mt-1.5 text-sm text-danger sm:pl-[15rem]">
                  {err}
                </p>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      <FormError>
        {save.error ? errorMessage(save.error) : null}
        {showErrors && hasErrors ? 'Fix the days marked above, then save.' : null}
      </FormError>
      {!disabled ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={copyMonday}
            disabled={!week[1]?.open || !!errors[1]}
          >
            <Copy aria-hidden />
            Copy Monday to all weekdays
          </Button>
          <div className="flex items-center gap-3">
            <span className={cn('text-sm text-ink-mute', dirty && 'text-ink')} aria-live="polite">
              {dirty ? 'Unsaved changes' : 'Saved'}
            </span>
            <Button type="submit" pending={save.isPending} disabled={!dirty}>
              Save hours
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
