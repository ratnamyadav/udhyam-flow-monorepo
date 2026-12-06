import { cn } from '@udyamflow/ui';

/** Today → 6 months free → per location. Shared shape with the pricing page. */
export function PriceTimeline({ className }: { className?: string }) {
  return (
    <ol className={cn('grid gap-0 sm:grid-cols-[1fr_2fr_1.4fr]', className)}>
      <li className="relative border-l-2 border-ink pb-6 pl-5 sm:border-l-0 sm:border-t-2 sm:pb-0 sm:pl-0 sm:pr-6 sm:pt-5">
        <span
          aria-hidden
          className="absolute -left-[7px] top-0 size-3 rounded-full bg-ink sm:-top-[7px] sm:left-0"
        />
        <p className="font-display text-lg font-semibold text-ink">Today</p>
        <p className="mt-1 text-sm text-ink-mute">Create your workspace. No card needed.</p>
      </li>
      <li className="relative border-l-2 border-dashed border-border-strong pb-6 pl-5 sm:border-l-0 sm:border-t-2 sm:pb-0 sm:pl-0 sm:pr-6 sm:pt-5">
        <p className="font-display text-lg font-semibold text-ink">Months 1 to 6</p>
        <p className="mt-1 text-sm text-ink-mute">
          Everything included, every location, <span className="text-ink">₹0</span>.
        </p>
      </li>
      <li className="relative border-l-2 border-brand pl-5 sm:border-l-0 sm:border-t-2 sm:pl-0 sm:pt-5">
        <span
          aria-hidden
          className="absolute -left-[7px] top-0 size-3 rounded-full bg-brand sm:-top-[7px] sm:left-0"
        />
        <p className="font-display text-lg font-semibold text-ink">From month 7</p>
        <p className="mt-1 text-sm text-ink-mute">
          <span className="font-display text-base font-semibold tabular-nums text-ink">₹299</span>{' '}
          per location a month in India
        </p>
        <p className="text-sm text-ink-mute">
          <span className="font-display text-base font-semibold tabular-nums text-ink">$10</span>{' '}
          per location a month elsewhere
        </p>
      </li>
    </ol>
  );
}
