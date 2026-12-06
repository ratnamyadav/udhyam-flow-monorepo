'use client';

import { Field, Input, Select } from '@udyamflow/ui';
import { trpc } from '@/lib/trpc/react';

// GST fields for a service: SAC code, GST slab, exempt. Suggestions are the
// common choice per profession under GST 2.0 (22 Sep 2025), shown as a
// hint; the owner (or their CA) decides.

export type ServiceGst = { sacCode: string; gstRateBps: number; gstExempt: boolean };

const SLABS = [0, 500, 1800, 4000];

const SUGGESTED: Record<string, ServiceGst & { note: string }> = {
  doctor: {
    sacCode: '999312',
    gstRateBps: 0,
    gstExempt: true,
    note: 'Healthcare by a clinical establishment is usually GST-exempt.',
  },
  therapist: {
    sacCode: '999319',
    gstRateBps: 0,
    gstExempt: true,
    note: 'Exempt when provided by a recognised health professional.',
  },
  teacher: {
    sacCode: '999293',
    gstRateBps: 1800,
    gstExempt: false,
    note: 'Private coaching and tuition are usually 18%.',
  },
  salon: {
    sacCode: '999721',
    gstRateBps: 500,
    gstExempt: false,
    note: 'Beauty services are 5% (without input tax credit) from 22 Sep 2025.',
  },
  fitness: {
    sacCode: '999723',
    gstRateBps: 500,
    gstExempt: false,
    note: 'Gyms, health clubs and yoga are 5% (without input tax credit) from 22 Sep 2025.',
  },
  sports: {
    sacCode: '999652',
    gstRateBps: 1800,
    gstExempt: false,
    note: 'Running a sports facility is usually 18%.',
  },
};

export function useSuggestedGst(): (ServiceGst & { note: string }) | null {
  const settings = trpc.tenant.getSettings.useQuery();
  return SUGGESTED[settings.data?.profession ?? ''] ?? null;
}

export function defaultServiceGst(s: ServiceGst | null): ServiceGst {
  return s
    ? { sacCode: s.sacCode, gstRateBps: s.gstRateBps, gstExempt: s.gstExempt }
    : { sacCode: '', gstRateBps: 1800, gstExempt: false };
}

/** "GST exempt", "18% GST", with the SAC code when there is one. */
export function gstWords(s: { sacCode: string | null; gstRateBps: number; gstExempt: boolean }) {
  const rate = s.gstExempt ? 'GST exempt' : `${s.gstRateBps / 100}% GST`;
  return s.sacCode ? `${rate}, SAC ${s.sacCode}` : rate;
}

/** SAC must be 4–8 digits when given (same rule as the server). */
export function sacError(sac: string): string | null {
  const v = sac.trim();
  if (!v) return null;
  return /^\d{4,8}$/.test(v) ? null : 'A SAC code is 4 to 8 digits, like 999721.';
}

export function ServiceGstInputs({
  value,
  onChange,
  sacErrorText,
}: {
  value: ServiceGst;
  onChange: (v: ServiceGst) => void;
  sacErrorText?: string | null;
}) {
  const hint = useSuggestedGst();
  return (
    <div className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="SAC code" optional error={sacErrorText}>
          <Input
            inputMode="numeric"
            placeholder={hint?.sacCode ?? '999721'}
            value={value.sacCode}
            onChange={(e) => onChange({ ...value, sacCode: e.target.value.replace(/\D/g, '') })}
          />
        </Field>
        <Field label="GST rate">
          <Select
            value={value.gstExempt ? 'exempt' : String(value.gstRateBps)}
            onChange={(e) =>
              onChange(
                e.target.value === 'exempt'
                  ? { ...value, gstExempt: true, gstRateBps: 0 }
                  : { ...value, gstExempt: false, gstRateBps: Number(e.target.value) },
              )
            }
          >
            {SLABS.map((bps) => (
              <option key={bps} value={bps}>
                {bps / 100}%
              </option>
            ))}
            <option value="exempt">Exempt</option>
          </Select>
        </Field>
      </div>
      <p className="text-xs text-ink-soft">
        Prices include GST.
        {hint
          ? ` Usual for your work: SAC ${hint.sacCode}, ${
              hint.gstExempt ? 'exempt' : `${hint.gstRateBps / 100}%`
            }. ${hint.note}`
          : null}
      </p>
    </div>
  );
}
