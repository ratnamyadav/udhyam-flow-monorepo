'use client';

import {
  ACCENT_PRESETS,
  type AccentPreset,
  contrastRatio,
  deriveAccentPalette,
  designColors,
  FONT_OPTIONS,
  type FontId,
  fontStack,
  isHexColor,
  paletteWarnings,
  readableTextOn,
} from '@udyamflow/tokens';
import { cn, Input } from '@udyamflow/ui';
import { Check, TriangleAlert } from 'lucide-react';

// Brand-editing controls shared by Settings → Branding and the onboarding
// brand step: accent presets, hex color fields, palette warnings and the
// font picker.

// Presets live in @udyamflow/tokens so the mobile setup flow offers the same
// colors; re-exported for existing imports.
export { ACCENT_PRESETS, type AccentPreset } from '@udyamflow/tokens';

export type Palette = { accent: string; accentSoft: string; accentInk: string };

/** Accepts "0f766e" / "#0F766E" and returns a lowercase "#0f766e"; other input unchanged. */
export function normalizeHexInput(raw: string): string {
  const v = raw.trim();
  if (/^[0-9a-fA-F]{6}$/.test(v)) return `#${v.toLowerCase()}`;
  if (isHexColor(v)) return v.toLowerCase();
  return v;
}

/** A new accent plus the tint/ink derived from it (when the hex is complete). */
export function paletteFromAccent(accent: string): Partial<Palette> & { accent: string } {
  return isHexColor(accent) ? { accent, ...deriveAccentPalette(accent) } : { accent };
}

export function isPresetSelected(p: AccentPreset, accent: string) {
  return p.accent.toLowerCase() === accent.toLowerCase();
}

/**
 * Why an accent can't be used at all, or null. Only truly unreadable choices
 * are blocked: button text (white or ink, whichever reads better) below 3:1
 * on the accent. Weaker contrast is a warning, not a block.
 */
export function accentBlockReason(accent: string): string | null {
  if (!isHexColor(accent)) return 'Pick a colour, or type a colour code like #0f766e.';
  if (contrastRatio(accent, readableTextOn(accent)) < 3) {
    return "Text on buttons in this colour can't be read. Pick a darker or a brighter colour.";
  }
  return null;
}

const ring = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

export function PresetSwatches({
  accent,
  onPick,
  compact = false,
  presets = ACCENT_PRESETS,
}: {
  accent: string;
  onPick: (p: AccentPreset) => void;
  /** Swatch-only buttons (onboarding) instead of swatch + label. */
  compact?: boolean;
  presets?: AccentPreset[];
}) {
  return (
    <fieldset
      aria-label="Accent presets"
      className={cn(
        'min-w-0',
        compact ? 'flex flex-wrap gap-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-3',
      )}
    >
      {presets.map((p) => {
        const on = isPresetSelected(p, accent);
        return compact ? (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            aria-label={p.label}
            title={p.label}
            onClick={() => onPick(p)}
            className={cn(
              'relative grid size-11 place-items-center rounded-[var(--radius-control)] ring-offset-2 ring-offset-surface',
              on && 'ring-2 ring-ink',
              ring,
            )}
            style={{ background: p.accent, color: readableTextOn(p.accent) }}
          >
            {on ? <Check aria-hidden className="size-4" /> : null}
          </button>
        ) : (
          <button
            type="button"
            key={p.id}
            aria-pressed={on}
            onClick={() => onPick(p)}
            className={cn(
              'flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-mute',
              on ? 'border-ink ring-1 ring-ink' : 'border-border-strong',
              ring,
            )}
          >
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-sm"
              style={{ background: p.accent }}
            />
            <span className="flex-1 text-sm text-ink">{p.label}</span>
            {on ? <Check aria-hidden className="size-4 text-ink" /> : null}
          </button>
        );
      })}
    </fieldset>
  );
}

export function ColorField({
  id,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
  /** Extra message shown under the field (e.g. an unreadable accent). */
  error?: string | null;
}) {
  const valid = isHexColor(value);
  const message = valid ? error : 'Pick a colour, or type a colour code like #0f766e.';
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-3">
        <input
          type="color"
          aria-label={`${label}: colour picker`}
          value={valid ? value : designColors.light.ink.toLowerCase()}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="size-11 shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-border-strong bg-surface p-1 sm:size-10"
        />
        <Input
          id={id}
          aria-label={`${label}: colour code`}
          value={value}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          onChange={(e) => onChange(normalizeHexInput(e.target.value))}
          className="flex-1 tabular-nums"
          aria-invalid={!!message || undefined}
          aria-describedby={message ? `${id}-error` : undefined}
        />
      </div>
      {message ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** Live accessibility hints for a palette. Warnings never block saving. */
export function PaletteWarnings({ palette }: { palette: Palette }) {
  // Invalid hex is reported next to the offending field instead.
  if (![palette.accent, palette.accentSoft, palette.accentInk].every(isHexColor)) return null;
  const warnings = paletteWarnings(palette);
  if (warnings.length === 0) return null;
  return (
    <div aria-live="polite" className="rounded-[var(--radius-control)] bg-warning-soft px-3 py-2.5">
      <p className="flex items-center gap-2 text-sm font-semibold text-warning">
        <TriangleAlert aria-hidden className="size-4 shrink-0" />
        {warnings.length === 1 ? 'Check this colour' : 'Check these colours'}
      </p>
      <ul className="mt-1 space-y-1 pl-6 text-sm text-ink">
        {warnings.map((w) => (
          <li key={w.message} className="list-disc">
            {w.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FontPicker({
  label,
  value,
  onChange,
  options = FONT_OPTIONS,
  sample,
}: {
  label: string;
  value: FontId;
  onChange: (id: FontId) => void;
  options?: typeof FONT_OPTIONS;
  /** Optional preview text rendered in each font instead of the font name. */
  sample?: string;
}) {
  return (
    <fieldset aria-label={label} className="grid min-w-0 grid-cols-2 gap-2">
      {options.map((f) => {
        const on = value === f.id;
        return (
          <button
            key={f.id}
            type="button"
            aria-pressed={on}
            aria-label={`${f.label}, ${f.vibe.toLowerCase()}`}
            onClick={() => onChange(f.id)}
            className={cn(
              'min-h-11 rounded-[var(--radius-control)] border bg-surface px-3 py-2.5 text-left transition-colors hover:bg-surface-mute',
              on ? 'border-ink ring-1 ring-ink' : 'border-border-strong',
              ring,
            )}
          >
            <span
              className="block truncate text-base leading-tight text-ink"
              style={{ fontFamily: fontStack(f.id) }}
            >
              {sample ?? f.label}
            </span>
            <span className="mt-0.5 flex justify-between gap-2 text-xs text-ink-mute">
              <span className="truncate">
                {sample ? `${f.label}, ${f.vibe.toLowerCase()}` : f.vibe}
              </span>
              {on ? <Check aria-hidden className="size-3.5 shrink-0 text-ink" /> : null}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
