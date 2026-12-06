'use client';

import { fontStack, isHexColor, type Profession, readableTextOn } from '@udyamflow/tokens';
import { cn } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import type { BookingLayout } from '@/lib/booking-copy';
import type { Palette } from './brand-controls';

// Live miniature of the public booking page (app/book/[orgSlug]) used by
// Settings → Branding and onboarding: same CSS vars, fonts, radius, density,
// copy and layout choice, drawn with the same parts (check-marked picks,
// date chips, slot grid, details, summary + button). Static: nothing in it
// is focusable.

export type PreviewBrand = Palette & {
  logoText: string;
  radius: number;
  density: 'compact' | 'comfortable';
  fontDisplay: string;
  fontUi: string;
  bookingLayout: BookingLayout;
};

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'UF'
  );
}

export function LogoBadge({
  size,
  logoUrl,
  text,
  accent,
  radius,
}: {
  size: number;
  logoUrl: string | null;
  text: string;
  accent: string;
  radius: number;
}) {
  return (
    <div
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden font-semibold',
        logoUrl && 'border border-border bg-surface',
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(12, Math.round(size * 0.3)),
        background: logoUrl ? undefined : accent,
        color: readableTextOn(accent),
        borderRadius: radius,
      }}
    >
      {logoUrl ? (
        // Tenant logos live on external object storage, not local assets.
        <img src={logoUrl} alt="Your logo" className="h-full w-full object-contain" />
      ) : (
        <span aria-hidden>{text}</span>
      )}
    </div>
  );
}

const CHIP = 'rounded-[var(--radius-control)] border';

function Tick({ className }: { className?: string }) {
  return <Check aria-hidden className={cn('size-3 shrink-0', className)} strokeWidth={3} />;
}

export function BookingPreview({
  draft,
  fallback,
  logoUrl,
  orgName,
  locationName,
  resources,
  headline,
  intro,
  customHeadline,
  customIntro,
  profession,
  mobile,
}: {
  draft: PreviewBrand;
  fallback: Palette;
  logoUrl: string | null;
  orgName: string;
  locationName: string | null;
  resources: { name: string; title: string | null }[];
  headline: string;
  intro: string;
  customHeadline: boolean;
  customIntro: boolean;
  profession: Profession;
  mobile: boolean;
}) {
  // While a hex is half-typed, keep previewing the last valid color.
  const hex = (v: string, fb: string) =>
    isHexColor(v) ? v : isHexColor(fb) ? fb : 'var(--color-ink)';
  const accent = hex(draft.accent, fallback.accent);
  const accentSoft = hex(draft.accentSoft, fallback.accentSoft);
  const accentInk = hex(draft.accentInk, fallback.accentInk);
  const vars = {
    '--accent': accent,
    '--accent-soft': accentSoft,
    '--accent-ink': accentInk,
    '--accent-fg': isHexColor(accent) ? readableTextOn(accent) : 'var(--color-surface)',
    '--radius': `${draft.radius}px`,
    '--radius-control': 'var(--radius)',
    '--radius-container': 'calc(var(--radius) * 1.75)',
    '--tenant-font-display': fontStack(draft.fontDisplay),
    '--tenant-font-ui': fontStack(draft.fontUi),
    '--font-display': 'var(--tenant-font-display)',
    fontFamily: 'var(--tenant-font-ui)',
  } as React.CSSProperties;

  const people =
    resources.length > 0
      ? resources
      : profession.sampleResources.slice(0, 3).map((r) => ({ name: r.name, title: r.title }));
  const slots = profession.sampleSlots.slice(0, mobile ? 6 : 8);
  const layout: BookingLayout = mobile ? 'stacked' : draft.bookingLayout;
  const pickedSlot = slots[1] ?? slots[0] ?? '';
  const days = ['Today', 'Tue', 'Wed', 'Thu', 'Fri'].slice(0, mobile ? 4 : 5);

  const Brand = (
    <div className="flex min-w-0 items-center gap-2.5">
      <LogoBadge
        size={34}
        logoUrl={logoUrl}
        text={draft.logoText || initials(orgName)}
        accent={accent}
        radius={draft.radius}
      />
      <div className="min-w-0">
        <div className="truncate font-display text-sm font-semibold">{orgName}</div>
        <div className="truncate text-xs opacity-80">{locationName ?? 'Your first location'}</div>
      </div>
    </div>
  );

  const Title = (
    <div
      className="font-display font-semibold leading-tight break-words"
      style={{ fontSize: mobile ? 20 : 24 }}
    >
      {headline}
    </div>
  );
  const Intro = (
    <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed break-words opacity-85">
      {intro}
    </p>
  );

  const Label = ({ children }: { children: React.ReactNode }) => (
    <div className="mb-1.5 text-xs font-semibold text-ink">{children}</div>
  );

  const People = (cols: number) => (
    <div>
      <Label>{profession.resourceLabel}</Label>
      <div
        className="grid"
        style={{ gap: 'var(--gap)', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {people.map((p, i) => (
          <div
            key={`${p.name}-${i}`}
            className={cn(
              CHIP,
              'flex items-center gap-2',
              i === 0
                ? 'border-accent bg-accent-soft shadow-[inset_0_0_0_1px_var(--accent)]'
                : 'border-border-strong bg-surface',
            )}
            style={{ padding: 'calc(var(--pad) - 6px) calc(var(--pad) - 4px)' }}
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-ink">{p.name}</div>
              {p.title && <div className="truncate text-xs text-ink-mute">{p.title}</div>}
            </div>
            <span
              className={cn(
                'grid size-4 shrink-0 place-items-center rounded-full border',
                i === 0 ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong',
              )}
            >
              {i === 0 ? <Tick className="size-2.5" /> : null}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const DateChips = (
    <div>
      <Label>Date</Label>
      <div className="flex" style={{ gap: 6 }}>
        {days.map((d, i) => (
          <div
            key={d}
            className={cn(
              CHIP,
              'grid min-w-0 flex-1 place-items-center px-1 py-1 text-center',
              i === 0
                ? 'border-accent bg-accent text-accent-fg'
                : i === 2
                  ? 'border-border bg-surface-mute text-ink-soft'
                  : 'border-border-strong bg-surface text-ink',
            )}
          >
            <span className="text-xs leading-tight">{d}</span>
            <span className="text-xs leading-tight">
              {i === 0 ? <Tick className="mx-auto" /> : i === 2 ? 'No times' : ' '}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const slotCell = (s: string, on: boolean) => (
    <div
      key={s}
      className={cn(
        CHIP,
        'flex items-center justify-center gap-1 font-display text-xs font-medium tabular-nums',
        on ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong bg-surface text-ink',
      )}
      style={{ minHeight: 32 }}
    >
      {on ? <Tick /> : null}
      {s}
    </div>
  );

  const SlotGrid = (cols: number) => (
    <div>
      <Label>Time</Label>
      <div
        className="grid"
        style={{ gap: 'var(--gap)', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {slots.map((s) => slotCell(s, s === pickedSlot))}
      </div>
    </div>
  );

  const Details = (
    <div>
      <Label>Your details</Label>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: mobile ? '1fr' : '1fr 1fr' }}>
        {['Name', 'Phone'].map((f) => (
          <div
            key={f}
            className={cn(
              CHIP,
              'border-border-strong bg-surface px-2 py-1.5 text-xs text-ink-soft',
            )}
          >
            {f}
          </div>
        ))}
      </div>
    </div>
  );

  const Summary = mobile ? null : (
    <div className="rounded-[var(--radius-container)] border border-border bg-surface p-3">
      <div className="flex justify-between text-xs">
        <span className="text-ink-mute">{people[0]?.name}</span>
        <span className="font-medium text-ink tabular-nums">Today, {pickedSlot}</span>
      </div>
      <div className="mt-2.5 grid h-9 place-items-center rounded-[var(--radius-control)] bg-accent text-xs font-medium text-accent-fg">
        Confirm booking
      </div>
    </div>
  );

  // Phones: the summary bar pinned to the bottom, like the real page.
  const StickyBar = mobile ? (
    <div className="flex items-center gap-2 border-t border-border bg-surface px-3 py-2.5">
      <div className="min-w-0 flex-1 text-xs">
        <div className="truncate font-medium text-ink tabular-nums">Today, {pickedSlot}</div>
        <div className="truncate text-ink-mute">{people[0]?.name}</div>
      </div>
      <div className="grid h-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-accent px-3 text-xs font-medium text-accent-fg">
        Confirm booking
      </div>
    </div>
  ) : null;

  const stack = (...nodes: React.ReactNode[]) => (
    <div className="grid" style={{ gap: 'calc(var(--pad) + 4px)' }}>
      {nodes}
    </div>
  );

  let body: React.ReactNode;
  if (layout === 'sidebar') {
    body = (
      <div className="grid min-h-[420px] grid-cols-[34%_1fr]">
        <div className="border-r border-border bg-surface" style={{ padding: 'var(--pad-lg)' }}>
          <div className="text-ink">{Brand}</div>
          <div className="mt-5">{People(1)}</div>
        </div>
        <div className="text-ink" style={{ padding: 'var(--pad-lg)' }}>
          {stack(
            <div key="t">
              {Title}
              <div className="text-ink-mute">{Intro}</div>
            </div>,
            <div key="d">{DateChips}</div>,
            <div key="s">{SlotGrid(4)}</div>,
            <div key="f">{Details}</div>,
            <div key="c">{Summary}</div>,
          )}
        </div>
      </div>
    );
  } else if (layout === 'stacked') {
    body = (
      <div style={{ padding: mobile ? 10 : 'var(--pad-lg)' }}>
        <div className="overflow-hidden rounded-[var(--radius-container)] border border-border bg-surface">
          <div className="bg-accent-soft text-accent-ink" style={{ padding: 'var(--pad-lg)' }}>
            {Brand}
            <div className="mt-4">{Title}</div>
            {Intro}
          </div>
          <div style={{ padding: 'var(--pad-lg)' }}>
            {stack(
              <div key="p">{People(mobile ? 1 : 2)}</div>,
              <div key="d">{DateChips}</div>,
              <div key="s">{SlotGrid(mobile ? 3 : 4)}</div>,
              <div key="f">{Details}</div>,
              Summary ? <div key="c">{Summary}</div> : null,
            )}
          </div>
          {StickyBar}
        </div>
      </div>
    );
  } else {
    const cols = days.slice(0, 4);
    body = (
      <div className="text-ink" style={{ padding: 'var(--pad-lg)' }}>
        <div className="mb-4">{Brand}</div>
        <div className="mb-4">
          {Title}
          <div className="text-ink-mute">{Intro}</div>
        </div>
        <div
          className="rounded-[var(--radius-container)] border border-border bg-surface"
          style={{ padding: 'var(--pad-lg)' }}
        >
          {stack(
            <div key="p">{People(3)}</div>,
            <div key="w">
              <Label>Time</Label>
              <div className="grid grid-cols-4" style={{ gap: 'var(--gap)' }}>
                {cols.map((c, ci) => (
                  <div key={c} className="flex flex-col" style={{ gap: 6 }}>
                    <div className="text-xs font-medium text-ink">{c}</div>
                    {slots.slice(ci, ci + 3).map((s, si) => slotCell(s, ci === 0 && si === 1))}
                  </div>
                ))}
              </div>
            </div>,
            <div key="f">{Details}</div>,
            <div key="c">{Summary}</div>,
          )}
        </div>
      </div>
    );
  }

  // Custom copy is shown on every layout; the flags are kept for callers.
  void customHeadline;
  void customIntro;

  return (
    <div className="overflow-hidden rounded-[var(--radius-container)] border border-border bg-surface-mute p-4">
      <div
        data-density={draft.density}
        aria-label="Preview of your booking page"
        role="img"
        className="mx-auto overflow-hidden rounded-[var(--radius-container)] border border-border bg-bg shadow-pop transition-[max-width] duration-300"
        style={{
          ...vars,
          maxWidth: mobile ? 375 : '100%',
          // Section padding scales with density (not one of the shared vars).
          ['--pad-lg' as string]: draft.density === 'compact' ? '16px' : '24px',
        }}
      >
        {body}
      </div>
    </div>
  );
}
