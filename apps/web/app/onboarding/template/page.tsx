'use client';

import { formatDuration, PROFESSIONS, TEMPLATES } from '@udyamflow/tokens';
import { cn } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useOnboarding } from '@/components/onboarding/store';
import { StepForm } from '@/components/onboarding/wizard-shell';

export default function StepTemplate() {
  const router = useRouter();
  const { state, patch, markDone } = useOnboarding();
  const created = !!state.organizationId;

  return (
    <StepForm
      step="template"
      title="What do customers book?"
      subtitle="The template names things the way you do and sets a starting length for bookings. You can switch later."
      wide
      onSubmit={() => {
        markDone('template');
        router.push('/onboarding/brand');
      }}
    >
      <fieldset disabled={created} className="min-w-0">
        <legend className="sr-only">Template</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((t) => {
            const p = PROFESSIONS[t.id];
            const active = state.templateId === t.id;
            return (
              <label
                key={t.id}
                className={cn(
                  'relative flex cursor-pointer flex-col rounded-[var(--radius-container)] border bg-surface p-4 transition-colors',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  active
                    ? 'border-ink ring-1 ring-ink'
                    : 'border-border-strong hover:bg-surface-mute',
                )}
              >
                <input
                  type="radio"
                  name="template"
                  value={t.id}
                  checked={active}
                  onChange={() => patch({ templateId: t.id })}
                  className="sr-only"
                />
                <span className="flex items-start justify-between gap-3">
                  <span className="font-display text-lg font-semibold text-ink">{t.title}</span>
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-full border',
                      active ? 'border-ink bg-ink text-surface' : 'border-border-strong',
                    )}
                  >
                    {active ? <Check className="size-3.5" /> : null}
                  </span>
                </span>
                <span className="mt-1 text-sm text-ink-mute">{t.tagline}</span>
                <span className="mt-4 border-t border-border pt-3 text-sm text-ink-mute">
                  Customers pick a <span className="text-ink">{p.resourceLabel.toLowerCase()}</span>
                  , then a{' '}
                  <span className="font-display font-semibold tabular-nums text-ink">
                    {formatDuration(p.slotDuration)}
                  </span>{' '}
                  {p.slotLabel.toLowerCase()}.
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </StepForm>
  );
}
