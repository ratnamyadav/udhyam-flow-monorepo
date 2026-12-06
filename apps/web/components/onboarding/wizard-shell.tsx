'use client';

import { Button, buttonVariants, cn, FormError, Skeleton } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect } from 'react';
import {
  furthestStep,
  STEP_LABELS,
  STEPS,
  type StepKey,
  stepComplete,
  useOnboarding,
} from './store';

export type { StepKey } from './store';

function currentStep(pathname: string): number {
  const i = STEPS.findIndex((k) => pathname === `/onboarding/${k}`);
  return i === -1 ? 0 : i;
}

/**
 * The step list. Completed steps show a tick and link back; the current one
 * is marked; steps past the first unfinished one can't be opened yet.
 * `compact` is the phone version: markers only, with the current label.
 */
export function StepRail({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const { state, hydrated } = useOnboarding();
  const current = currentStep(pathname);
  const furthest = hydrated ? furthestStep(state) : 0;

  return (
    <nav aria-label="Setup steps">
      <ol className={cn(compact ? 'flex items-center gap-1' : 'space-y-1')}>
        {STEPS.map((key, i) => {
          const done = hydrated && stepComplete(state, key) && i !== current;
          const isCurrent = i === current;
          const reachable = i <= furthest && !(key === 'ready' && !state.organizationId);
          const marker = (
            <span
              aria-hidden
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full font-display text-xs font-semibold tabular-nums',
                isCurrent
                  ? 'bg-brand text-on-brand'
                  : done
                    ? 'bg-ink text-surface'
                    : 'border border-border-strong text-ink-soft',
              )}
            >
              {done ? <Check className="size-3.5" /> : i + 1}
            </span>
          );
          const status = isCurrent ? 'current step' : done ? 'done' : reachable ? '' : 'not yet';
          const label = (
            <span
              className={cn(
                compact && 'sr-only',
                'text-sm',
                isCurrent
                  ? 'font-semibold text-ink'
                  : reachable
                    ? 'text-ink-mute'
                    : 'text-ink-soft',
              )}
            >
              {STEP_LABELS[key]}
              {status ? <span className="sr-only">, {status}</span> : null}
            </span>
          );
          const cls = cn(
            'flex items-center gap-3 rounded-[var(--radius-control)]',
            compact ? 'size-11 justify-center' : 'min-h-11 px-2',
          );
          return (
            <li key={key}>
              {reachable && !isCurrent ? (
                <Link href={`/onboarding/${key}`} className={cn(cls, 'hover:bg-surface-mute')}>
                  {marker}
                  {label}
                </Link>
              ) : (
                <span
                  className={cls}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-disabled={!reachable || undefined}
                >
                  {marker}
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Sends the owner back to the first unfinished step if they jump ahead by URL. */
export function StepGuard({ step, children }: { step: StepKey; children: ReactNode }) {
  const router = useRouter();
  const { state, hydrated } = useOnboarding();
  const index = STEPS.indexOf(step);
  const furthest = hydrated ? furthestStep(state) : 0;
  const blocked = hydrated && index > furthest;

  useEffect(() => {
    if (blocked) router.replace(`/onboarding/${STEPS[furthest]}`);
  }, [blocked, furthest, router]);

  if (!hydrated || blocked) {
    return (
      <div role="status" aria-label="Loading" className="space-y-4 px-4 py-10 sm:px-10">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <Skeleton className="h-11 w-full max-w-md" />
        <Skeleton className="h-11 w-full max-w-md" />
      </div>
    );
  }
  return <>{children}</>;
}

/**
 * One wizard step as a real form: Enter submits, which validates and moves
 * on. The footer (Back + the step's action) sticks to the bottom on phones.
 */
export function StepForm({
  step,
  title,
  subtitle,
  onSubmit,
  submitLabel = 'Continue',
  pending,
  error,
  children,
  wide,
}: {
  step: StepKey;
  title: string;
  subtitle?: ReactNode;
  onSubmit: () => void | Promise<void>;
  submitLabel?: string;
  pending?: boolean;
  error?: string | null;
  children: ReactNode;
  wide?: boolean;
}) {
  const index = STEPS.indexOf(step);
  const prev = index > 0 ? STEPS[index - 1] : null;

  function handle(e: FormEvent) {
    e.preventDefault();
    if (!pending) void onSubmit();
  }

  return (
    <StepGuard step={step}>
      <form onSubmit={handle} noValidate className="flex min-h-full flex-1 flex-col">
        <div className={cn('flex-1 px-4 py-8 sm:px-10 sm:py-12', wide ? 'max-w-5xl' : 'max-w-2xl')}>
          <p className="text-sm text-ink-soft">
            Step {index + 1} of {STEPS.length}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold leading-tight text-ink [font-stretch:112%] sm:text-3xl">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-3 max-w-[60ch] text-base text-ink-mute">{subtitle}</p>
          ) : null}
          <div className="mt-8">{children}</div>
        </div>
        <div className="sticky bottom-0 border-t border-border bg-surface px-4 py-3 sm:px-10">
          <FormError className="mb-3">{error}</FormError>
          <div className="flex items-center justify-between gap-3">
            {prev ? (
              <Link href={`/onboarding/${prev}`} className={buttonVariants({ variant: 'outline' })}>
                Back
              </Link>
            ) : (
              <span />
            )}
            <Button type="submit" pending={pending}>
              {submitLabel}
            </Button>
          </div>
        </div>
      </form>
    </StepGuard>
  );
}
