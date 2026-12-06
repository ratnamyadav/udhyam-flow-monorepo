'use client';

import { FONT_OPTIONS, fontStack, isHexColor } from '@udyamflow/tokens';
import { cn, Field, Input } from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { accentScope } from '@/components/marketing/accent-scope';
import { useOnboarding } from '@/components/onboarding/store';
import { StepForm } from '@/components/onboarding/wizard-shell';
import {
  accentBlockReason,
  ColorField,
  FontPicker,
  PaletteWarnings,
  PresetSwatches,
  paletteFromAccent,
} from '@/components/theme/brand-controls';
import { professionFor } from '@/lib/booking-copy';

// A short curated subset keeps this step light; every font is available later
// in Settings → Branding.
const ONBOARDING_FONTS = FONT_OPTIONS.filter((f) =>
  ['inter', 'dm-sans', 'fraunces', 'playfair'].includes(f.id),
);

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const out = words.length > 1 ? `${words[0]![0]}${words[1]![0]}` : (words[0]?.slice(0, 2) ?? '');
  return out.toUpperCase();
}

export default function StepBrand() {
  const router = useRouter();
  const { state, patch, markDone } = useOnboarding();
  const created = !!state.organizationId;
  const profession = professionFor(state.templateId);
  const [accentError, setAccentError] = useState<string | null>(null);
  const accentRef = useRef<HTMLDivElement>(null);
  const logo = state.logoText || initials(state.business) || 'UF';
  const palette = {
    accent: state.accent,
    accentSoft: state.accentSoft,
    accentInk: state.accentInk,
  };
  const blocked = accentBlockReason(state.accent);

  function submit() {
    if (created) {
      router.push('/onboarding/locations');
      return;
    }
    const problem = ![state.accentSoft, state.accentInk].every(isHexColor)
      ? 'Pick a colour, or type a colour code like #0f766e.'
      : blocked;
    setAccentError(problem);
    if (problem) {
      accentRef.current?.querySelector<HTMLInputElement>('input:not([type=color])')?.focus();
      return;
    }
    markDone('brand', { logoText: logo.slice(0, 4) });
    router.push('/onboarding/locations');
  }

  return (
    <StepForm
      step="brand"
      title="Make the booking page yours"
      subtitle="Your initials, a colour and a heading font are enough to start. Upload a logo and fine-tune the rest in Settings."
      wide
      onSubmit={submit}
    >
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_360px]">
        <fieldset disabled={created} className="min-w-0 max-w-lg space-y-7">
          <Field label="Logo initials" hint="Up to 4 letters, shown in a coloured square.">
            <Input
              name="logo"
              maxLength={4}
              value={state.logoText}
              placeholder={initials(state.business) || 'UF'}
              onChange={(e) => patch({ logoText: e.target.value.toUpperCase().replace(/\s/g, '') })}
              className="max-w-32"
            />
          </Field>

          <div ref={accentRef} className="space-y-3">
            <p className="text-sm font-medium text-ink">Colour</p>
            <PresetSwatches
              compact
              accent={state.accent}
              onPick={(p) => {
                setAccentError(null);
                patch({ accent: p.accent, accentSoft: p.accentSoft, accentInk: p.accentInk });
              }}
            />
            <ColorField
              id="accent"
              label="Your own colour"
              value={state.accent}
              error={accentError ?? blocked}
              onChange={(hex) => {
                setAccentError(null);
                patch(paletteFromAccent(hex));
              }}
            />
            <p className="text-xs text-ink-soft">
              Any colour works. We pick a matching tint and text shade for it.
            </p>
            {!blocked ? <PaletteWarnings palette={palette} /> : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-ink">Heading font</p>
            <FontPicker
              label="Heading font"
              value={state.fontDisplay}
              onChange={(fontDisplay) => patch({ fontDisplay })}
              options={ONBOARDING_FONTS}
            />
          </div>

          <Field label="Corner roundness" id="radius">
            <div className="flex items-center gap-3">
              <input
                id="radius"
                type="range"
                min={0}
                max={24}
                value={state.radius}
                aria-valuetext={state.radius === 0 ? 'Square' : `${state.radius} pixels`}
                onChange={(e) => patch({ radius: Number(e.target.value) })}
                className="h-11 flex-1 accent-ink"
              />
              <span className="w-12 text-sm tabular-nums text-ink-mute">{state.radius}px</span>
            </div>
          </Field>
        </fieldset>

        <section
          aria-label="Preview of your booking page"
          style={isHexColor(state.accent) ? accentScope(palette) : undefined}
          className="h-fit rounded-[var(--radius-container)] border border-border bg-surface p-5 xl:sticky xl:top-8"
        >
          <p className="text-sm text-ink-soft">Preview</p>
          <div className="mt-4 flex items-center gap-3">
            <span
              className="grid size-12 shrink-0 place-items-center bg-accent text-base font-semibold text-accent-fg"
              style={{ borderRadius: state.radius }}
            >
              {logo}
            </span>
            <span
              className="min-w-0 truncate text-xl font-semibold text-ink"
              style={{ fontFamily: fontStack(state.fontDisplay) }}
            >
              {state.business || 'Your business'}
            </span>
          </div>
          <p className="mt-4 text-sm text-ink-mute">
            Book {profession.slotLabel.toLowerCase() === 'appointment' ? 'an' : 'a'}{' '}
            {profession.slotLabel.toLowerCase()}
          </p>
          <div aria-hidden className="mt-3 grid grid-cols-3 gap-2">
            {['9:00 am', '9:30 am', '10:00 am'].map((s, i) => (
              <span
                key={s}
                className={cn(
                  'grid h-10 place-items-center border text-sm font-medium tabular-nums',
                  i === 1
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border-strong text-ink',
                )}
                style={{ borderRadius: state.radius }}
              >
                {s}
              </span>
            ))}
          </div>
          <span
            aria-hidden
            className="mt-4 flex h-11 items-center justify-center bg-accent text-sm font-semibold text-accent-fg"
            style={{ borderRadius: state.radius }}
          >
            Book 9:30 am
          </span>
        </section>
      </div>
    </StepForm>
  );
}
