'use client';

import { formatDate, formatDuration, formatMoney, formatTime } from '@udyamflow/tokens';
import { Button, cn, DayGrid, type DayGridBlock, useNow } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { addDaysYmd, ymdInZone } from '@/lib/timezones';
import { accentScope } from './accent-scope';
import {
  accentFor,
  blocksFor,
  DEMO_BUSINESSES,
  DEMO_TZ,
  type DemoBusiness,
  istDate,
} from './demo-data';

type BizId = DemoBusiness['id'];

function minutesIST(d: Date): number {
  return Math.round(((d.getTime() + 330 * 60_000) % 86_400_000) / 60_000);
}

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function overlaps(a: DayGridBlock, start: Date, end: Date) {
  return new Date(a.start).getTime() < end.getTime() && new Date(a.end).getTime() > start.getTime();
}

/**
 * The landing hero: an example business's appointment book (the real DayGrid)
 * next to its customer-facing booking card. Booking a time in the card writes
 * it into the book. Switching the business type changes the columns, the
 * services and the tenant's accent — on the card only, as on a real booking
 * page.
 */
export function HeroBook() {
  const [bizId, setBizId] = useState<BizId>('clinic');
  const [added, setAdded] = useState<Partial<Record<BizId, DayGridBlock[]>>>({});
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const now = useNow();

  const biz = DEMO_BUSINESSES.find((b) => b.id === bizId) ?? DEMO_BUSINESSES[0]!;
  const accent = accentFor(biz);

  // Show today while there's still time to book; otherwise tomorrow.
  const todayYmd = ymdInZone(now, DEMO_TZ);
  const isToday = minutesIST(now) < biz.hours[1] * 60 - 90;
  const ymd = isToday ? todayYmd : addDaysYmd(todayYmd, 1);

  const blocks = useMemo(
    () => [...blocksFor(biz, ymd, isToday ? now : null), ...(added[biz.id] ?? [])],
    [biz, ymd, isToday, now, added],
  );

  return (
    <div className="mt-10 sm:mt-14">
      <fieldset className="min-w-0">
        <legend className="mb-3 text-sm font-medium text-ink">See a day at a</legend>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {DEMO_BUSINESSES.map((b) => (
            <label
              key={b.id}
              className={cn(
                'relative flex h-11 shrink-0 cursor-pointer items-center rounded-[var(--radius-control)] border px-4 text-sm font-medium transition-colors',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                b.id === bizId
                  ? 'border-ink bg-ink text-surface'
                  : 'border-border-strong bg-surface text-ink hover:bg-surface-mute',
              )}
            >
              <input
                type="radio"
                name="demo-business"
                value={b.id}
                checked={b.id === bizId}
                onChange={() => setBizId(b.id)}
                className="sr-only"
              />
              {b.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="font-display text-lg font-semibold text-ink">
              {biz.name}, {biz.city}
            </p>
            <p className="text-sm text-ink-soft">
              {mounted
                ? `${isToday ? 'Today' : 'Tomorrow'}, ${formatDate(istDate(ymd, '12:00'), DEMO_TZ, { year: 'never' })}`
                : ' '}
              <span className="sr-only">. </span>
              <span className="ml-2 rounded-full bg-surface-mute px-2 py-0.5 text-xs text-ink-mute">
                Example business
              </span>
            </p>
          </div>
          {mounted ? (
            <DayGrid
              key={biz.id}
              label={`Appointment book for ${biz.name}, an example business`}
              columns={biz.columns}
              blocks={blocks}
              timeZone={DEMO_TZ}
              hours={biz.hours}
              now={isToday ? now : null}
              hourHeight={biz.step === 30 ? 56 : 52}
              className="animate-fade-in"
              renderBlock={(b) => (
                <>
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <span className="shrink-0 font-display text-xs font-semibold tabular-nums stretch-condensed">
                      {formatTime(b.start, DEMO_TZ)}
                    </span>
                    <span className="truncate text-sm font-semibold leading-tight">{b.title}</span>
                  </span>
                  <span className="block truncate text-xs text-ink-mute">{b.detail}</span>
                  {b.id.startsWith('new-') ? (
                    <span className="mt-auto w-fit rounded-[var(--radius-control)] bg-brand px-1.5 text-xs font-semibold text-on-brand">
                      Just booked
                    </span>
                  ) : null}
                </>
              )}
            />
          ) : (
            <div
              aria-hidden
              className="rounded-[var(--radius-container)] border border-border bg-bg"
              style={{ height: (biz.hours[1] - biz.hours[0]) * (biz.step === 30 ? 56 : 52) + 52 }}
            />
          )}
          <p className="mt-2 text-sm text-ink-soft">
            What the owner sees: one column per {biz.columnWord}, bookings as they come in, a
            marigold line at the current time. Striped blocks are waiting for payment.
          </p>
        </div>

        <BookingCard
          key={biz.id}
          biz={biz}
          accentStyle={accentScope(accent)}
          ymd={ymd}
          now={isToday ? now : null}
          blocks={blocks}
          mounted={mounted}
          onBook={(block) => setAdded((a) => ({ ...a, [biz.id]: [...(a[biz.id] ?? []), block] }))}
        />
      </div>
    </div>
  );
}

function BookingCard({
  biz,
  accentStyle,
  ymd,
  now,
  blocks,
  mounted,
  onBook,
}: {
  biz: DemoBusiness;
  accentStyle: React.CSSProperties;
  ymd: string;
  now: Date | null;
  blocks: DayGridBlock[];
  mounted: boolean;
  onBook: (b: DayGridBlock) => void;
}) {
  const [serviceId, setServiceId] = useState(biz.services[0]!.id);
  const [slot, setSlot] = useState<string | null>(null);
  const [booked, setBooked] = useState<{ time: string; column: string } | null>(null);
  const service = biz.services.find((s) => s.id === serviceId) ?? biz.services[0]!;

  const slots = useMemo(() => {
    const out: Array<{ key: string; start: Date; columnId: string }> = [];
    const earliest = now ? now.getTime() + 15 * 60_000 : 0;
    for (let m = biz.hours[0] * 60; m + service.minutes <= biz.hours[1] * 60; m += biz.step) {
      const start = istDate(ymd, hhmm(m));
      if (start.getTime() < earliest) continue;
      const end = new Date(start.getTime() + service.minutes * 60_000);
      const free = biz.columns.find(
        (c) =>
          !blocks.some(
            (b) => b.columnId === c.id && b.status !== 'cancelled' && overlaps(b, start, end),
          ),
      );
      if (free) out.push({ key: start.toISOString(), start, columnId: free.id });
      if (out.length >= 8) break;
    }
    return out;
  }, [biz, ymd, now, blocks, service.minutes]);

  const chosen = slots.find((s) => s.key === slot) ?? null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    const column = biz.columns.find((c) => c.id === chosen.columnId);
    onBook({
      id: `new-${chosen.key}-${chosen.columnId}`,
      columnId: chosen.columnId,
      start: chosen.start,
      end: new Date(chosen.start.getTime() + service.minutes * 60_000),
      title: 'You',
      detail: service.name,
      status: 'confirmed',
    });
    setBooked({ time: formatTime(chosen.start, DEMO_TZ), column: column?.name ?? '' });
    setSlot(null);
  }

  return (
    <section
      aria-label={`${biz.name} booking page, example`}
      style={accentStyle}
      className="rounded-[var(--radius-container)] border border-border bg-surface p-5"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-accent font-display text-sm font-semibold text-accent-fg"
        >
          {biz.initials}
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold text-ink">{biz.name}</p>
          <p className="text-xs text-ink-soft">What your customer sees</p>
        </div>
      </div>

      <div aria-live="polite">
        {booked ? (
          <div className="mt-5 rounded-[var(--radius-control)] bg-accent-soft p-4 text-accent-ink">
            <p className="flex items-center gap-2 font-semibold">
              <Check className="size-4" aria-hidden />
              Booked for {booked.time}
            </p>
            <p className="mt-1 text-sm">
              It's in {booked.column}'s column now. On a real page the customer pays by UPI or card
              first, and gets an email with a link to change or cancel.
            </p>
          </div>
        ) : null}
      </div>

      <form onSubmit={submit} className="mt-5 space-y-5">
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-ink">Service</legend>
          <div className="grid gap-2">
            {biz.services.map((s) => (
              <label
                key={s.id}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] border px-3 py-2 text-sm',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  s.id === serviceId
                    ? 'border-accent bg-accent-soft text-accent-ink'
                    : 'border-border-strong text-ink hover:bg-surface-mute',
                )}
              >
                <input
                  type="radio"
                  name={`svc-${biz.id}`}
                  value={s.id}
                  checked={s.id === serviceId}
                  onChange={() => {
                    setServiceId(s.id);
                    setSlot(null);
                  }}
                  className="sr-only"
                />
                <span className="min-w-0">
                  <span className="block font-medium">{s.name}</span>
                  <span className="block text-xs opacity-80">{formatDuration(s.minutes)}</span>
                </span>
                <span className="shrink-0 font-display font-semibold tabular-nums">
                  {formatMoney(s.pricePaise, 'INR')}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-ink">
            {mounted
              ? `${now ? 'Today' : 'Tomorrow'}, ${formatDate(istDate(ymd, '12:00'), DEMO_TZ, { year: 'never' })}`
              : 'Pick a time'}
          </legend>
          {!mounted ? (
            <div className="h-24" />
          ) : slots.length === 0 ? (
            <p className="text-sm text-ink-mute">The day is full. Pick the other service.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
              {slots.map((s) => (
                <label
                  key={s.key}
                  className={cn(
                    'flex h-11 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border font-display text-sm font-semibold tabular-nums',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                    s.key === slot
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border-strong text-ink hover:bg-surface-mute',
                  )}
                >
                  <input
                    type="radio"
                    name={`slot-${biz.id}`}
                    value={s.key}
                    checked={s.key === slot}
                    onChange={() => {
                      setSlot(s.key);
                      setBooked(null);
                    }}
                    className="sr-only"
                  />
                  {formatTime(s.start, DEMO_TZ)}
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <Button type="submit" variant="accent" size="lg" className="w-full" disabled={!chosen}>
          {chosen
            ? `Book ${formatTime(chosen.start, DEMO_TZ)} for ${formatMoney(service.pricePaise, 'INR')}`
            : `Pick a time to book`}
        </Button>
      </form>
    </section>
  );
}
