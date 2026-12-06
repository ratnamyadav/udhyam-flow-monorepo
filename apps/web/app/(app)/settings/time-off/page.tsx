'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { formatDate, formatDateTime, formatTime } from '@udyamflow/tokens';
import {
  Button,
  buttonVariants,
  Checkbox,
  type Column,
  DataList,
  Dialog,
  EmptyState,
  Field,
  FormError,
  Input,
  Notice,
  Page,
  QueryError,
  Select,
  SkeletonList,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { CalendarOff, Plus } from 'lucide-react';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { useActiveLocation } from '@/components/app-shell/location-context';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { ymdInZone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';

type Outputs = inferRouterOutputs<AppRouter>;
type TimeOff = Outputs['timeOff']['list'][number];
type Added = Outputs['timeOff']['add'];

function isMidnight(d: Date, tz: string) {
  return minutesOf(d, tz) === 0;
}
function minutesOf(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** "Sat 6 Dec, all day", "Sat 6 Dec to Mon 8 Dec", "Sat 6 Dec, 1:00 pm to 2:00 pm". */
function when(t: { startsAt: Date; endsAt: Date; timezone: string }) {
  const { startsAt: start, endsAt: end, timezone: tz } = t;
  // Whole days are stored as local midnight to midnight; show them as dates.
  if (isMidnight(start, tz) && isMidnight(end, tz)) {
    const a = formatDate(start, tz);
    const b = formatDate(new Date(end.getTime() - 1), tz);
    return a === b ? `${a}, all day` : `${a} to ${b}`;
  }
  const sameDay = ymdInZone(start, tz) === ymdInZone(end, tz);
  return sameDay
    ? `${formatDate(start, tz)}, ${formatTime(start, tz)} to ${formatTime(end, tz)}`
    : `${formatDateTime(start, tz)} to ${formatDateTime(end, tz)}`;
}

export default function TimeOffPage() {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const loc = useActiveLocation();
  const list = trpc.timeOff.list.useQuery();
  const team = trpc.resource.list.useQuery();
  const [adding, setAdding] = useState(false);
  const [result, setResult] = useState<Added | null>(null);

  const remove = trpc.timeOff.remove.useMutation({
    onSuccess: async () => {
      await utils.timeOff.list.invalidate();
      toast.success('Time off removed');
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't remove the time off.")),
  });

  const multi = loc.locations.length > 1;
  const rows = (list.data ?? []).filter((t) => !loc.filterId || t.locationId === loc.filterId);

  async function onRemove(t: TimeOff) {
    const ok = await confirm({
      title: 'Remove this time off?',
      body: `${who(t)}, ${when(t)}. Those times can be booked again.`,
      confirmLabel: 'Remove time off',
      cancelLabel: 'Keep it',
      tone: 'danger',
    });
    if (ok) remove.mutate({ id: t.id });
  }

  function who(t: TimeOff) {
    if (t.resourceName) return t.resourceName;
    return multi ? `Everyone at ${t.locationName}` : 'Everyone';
  }

  const columns: Column<TimeOff>[] = [
    {
      key: 'who',
      header: 'Who',
      cell: (t) => (
        <span className="block min-w-0">
          <span className="block font-medium text-ink">{who(t)}</span>
          {t.reason ? <span className="block text-sm text-ink-mute">{t.reason}</span> : null}
        </span>
      ),
    },
    {
      key: 'when',
      header: 'When',
      width: '1.4fr',
      mobileLabel: true,
      cell: (t) => <span className="tabular-nums">{when(t)}</span>,
    },
  ];

  const loadError = list.error ?? team.error ?? loc.error;

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/time-off"
        description="Blocked time disappears from your booking page. Bookings already made stay put; we list them so you can move or cancel them."
        actions={
          rows.length ? (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              Block time
            </Button>
          ) : undefined
        }
      />
      {result ? <ConflictNotice result={result} onDismiss={() => setResult(null)} /> : null}
      {loadError ? (
        <QueryError
          message={errorMessage(loadError)}
          retrying={list.isFetching || team.isFetching}
          onRetry={() => {
            void list.refetch();
            void team.refetch();
            loc.refetch();
          }}
        />
      ) : !list.data || !team.data || loc.isLoading ? (
        <SkeletonList rows={3} />
      ) : (
        <DataList
          rows={rows}
          columns={columns}
          rowKey={(t) => t.id}
          caption="Time off coming up"
          actions={(t) =>
            t.resourceId || isAdmin ? (
              <Button
                variant="danger-ghost"
                size="sm"
                pending={remove.isPending && remove.variables?.id === t.id}
                onClick={() => onRemove(t)}
              >
                Remove<span className="sr-only"> time off for {who(t)}</span>
              </Button>
            ) : null
          }
          empty={
            <EmptyState
              icon={<CalendarOff />}
              title="Nothing blocked"
              body="Add a holiday, a day away or a lunch break, and nobody can book it."
              action={
                <Button onClick={() => setAdding(true)}>
                  <Plus aria-hidden />
                  Block time
                </Button>
              }
            />
          }
        />
      )}
      {adding && team.data ? (
        <BlockTimeDialog
          team={team.data}
          onClose={() => setAdding(false)}
          onAdded={(r) => {
            setAdding(false);
            setResult(r);
          }}
        />
      ) : null}
    </Page>
  );
}

function ConflictNotice({ result, onDismiss }: { result: Added; onDismiss: () => void }) {
  const n = result.conflicts.length;
  if (n === 0) return null;
  return (
    <Notice
      tone="warning"
      className="mb-6"
      title={`${n} ${n === 1 ? 'booking is' : 'bookings are'} still in that time`}
      action={
        <span className="flex flex-wrap gap-2">
          <Link href="/bookings" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Open bookings
          </Link>
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            Dismiss
          </Button>
        </span>
      }
    >
      <p>Move or cancel them so nobody turns up while you're away:</p>
      <ul className="mt-1 space-y-0.5">
        {result.conflicts.map((c) => (
          <li key={c.id}>
            {c.customerName} with {c.resourceName}, {formatDateTime(c.slotStart, result.timezone)}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

type Errors = Partial<Record<'endDate' | 'endTime' | 'startDate', string>>;

function BlockTimeDialog({
  team,
  onClose,
  onAdded,
}: {
  team: Outputs['resource']['list'];
  onClose: () => void;
  onAdded: (r: Added) => void;
}) {
  const formId = useId();
  const { isAdmin } = useWorkspace();
  const loc = useActiveLocation();
  const utils = trpc.useUtils();
  const toast = useToast();
  const multi = loc.locations.length > 1;

  // "loc:<id>" = everyone at a location, "res:<id>" = one team member.
  // Closing a whole location is for owners and admins only.
  const scoped = loc.filterId ? loc.locations.filter((l) => l.id === loc.filterId) : loc.locations;
  const options = [
    ...(isAdmin ? scoped : []).map((l) => ({
      value: `loc:${l.id}`,
      label: multi ? `Everyone at ${l.name}` : 'Everyone',
      tz: l.timezone,
    })),
    ...team
      .filter((r) => !loc.filterId || r.locationId === loc.filterId)
      .map((r) => ({
        value: `res:${r.id}`,
        label: r.name,
        tz: loc.locations.find((l) => l.id === r.locationId)?.timezone ?? 'UTC',
      })),
  ];

  const [who, setWho] = useState(options[0]?.value ?? '');
  const tz = options.find((o) => o.value === who)?.tz ?? loc.location?.timezone ?? 'UTC';
  const today = ymdInZone(new Date(), tz);
  const [form, setForm] = useState({
    startDate: today,
    endDate: '',
    partDay: false,
    startTime: '13:00',
    endTime: '14:00',
    reason: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const endDateRef = useRef<HTMLInputElement>(null);
  const endTimeRef = useRef<HTMLInputElement>(null);
  const startDateRef = useRef<HTMLInputElement>(null);
  const dirty = form.endDate !== '' || form.reason !== '' || form.partDay;
  const canClose = useDialogGuard(dirty, onClose);

  const add = trpc.timeOff.add.useMutation({
    onSuccess: async (res) => {
      await Promise.all([utils.timeOff.list.invalidate(), utils.booking.invalidate()]);
      toast.success('Time blocked');
      onAdded(res);
    },
  });

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors({});
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Errors = {};
    if (form.startDate < today) errs.startDate = "Time off can't start in the past.";
    if (form.endDate && form.endDate < form.startDate)
      errs.endDate = 'The last day has to be on or after the first.';
    if (form.partDay && form.endTime <= form.startTime)
      errs.endTime = 'Pick an end time after the start time.';
    setErrors(errs);
    if (errs.startDate) return startDateRef.current?.focus();
    if (errs.endDate) return endDateRef.current?.focus();
    if (errs.endTime) return endTimeRef.current?.focus();
    const [kind, id] = who.split(':');
    add.mutate({
      locationId: kind === 'loc' ? id : undefined,
      resourceId: kind === 'res' ? id : undefined,
      startDate: form.startDate,
      endDate: form.endDate || undefined,
      startTime: form.partDay ? form.startTime : undefined,
      endTime: form.partDay ? form.endTime : undefined,
      reason: form.reason.trim() || undefined,
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      canClose={canClose}
      title="Block time"
      description="Nobody can book it. Bookings already made in that time stay; we'll list them."
      footer={
        <>
          <Button variant="outline" onClick={() => canClose() && onClose()}>
            Cancel
          </Button>
          <Button type="submit" form={formId} pending={add.isPending} disabled={!who}>
            Block time
          </Button>
        </>
      }
    >
      {options.length === 0 ? (
        <Notice title="Nobody to block time for yet">
          Add team members under Team members first, then block their time off here.
        </Notice>
      ) : (
        <form id={formId} noValidate onSubmit={submit} className="space-y-4">
          <Field label="Who">
            <Select value={who} onChange={(e) => setWho(e.target.value)}>
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First day" error={errors.startDate} required>
              <Input
                ref={startDateRef}
                type="date"
                min={today}
                value={form.startDate}
                onChange={(e) => set('startDate', e.target.value || today)}
              />
            </Field>
            <Field
              label="Last day"
              optional
              error={errors.endDate}
              hint="Leave empty for a single day."
            >
              <Input
                ref={endDateRef}
                type="date"
                min={form.startDate}
                value={form.endDate}
                onChange={(e) => set('endDate', e.target.value)}
              />
            </Field>
          </div>
          <Checkbox
            label="Only part of the day"
            description="For a break or a late start. The same hours on every day in the range."
            checked={form.partDay}
            onCheckedChange={(v) => set('partDay', v)}
          />
          {form.partDay ? (
            <div className="grid grid-cols-2 gap-4">
              <Field label="From">
                <Input
                  type="time"
                  step={300}
                  value={form.startTime}
                  onChange={(e) => set('startTime', e.target.value)}
                />
              </Field>
              <Field label="Until" error={errors.endTime}>
                <Input
                  ref={endTimeRef}
                  type="time"
                  step={300}
                  value={form.endTime}
                  onChange={(e) => set('endTime', e.target.value)}
                />
              </Field>
            </div>
          ) : null}
          <Field label="Reason" optional>
            <Input
              placeholder="Diwali, leave, lunch"
              maxLength={200}
              value={form.reason}
              onChange={(e) => set('reason', e.target.value)}
            />
          </Field>
          <FormError>{add.error ? errorMessage(add.error) : null}</FormError>
        </form>
      )}
    </Dialog>
  );
}
