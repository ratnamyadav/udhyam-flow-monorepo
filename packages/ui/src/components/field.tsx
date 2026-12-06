'use client';

import { createContext, type ReactNode, useContext, useId } from 'react';
import { cn } from '../cn';
import { Label } from './label';

type FieldCtx = {
  id: string;
  hintId?: string;
  errorId?: string;
  invalid: boolean;
  required?: boolean;
};
const Ctx = createContext<FieldCtx | null>(null);

/**
 * Label + control + hint + error, wired for assistive tech. Any Input,
 * Select or Textarea inside picks up id, aria-describedby, aria-invalid and
 * required automatically.
 *
 *   <Field label="Business name" error={errors.name} hint="Shown on your booking page">
 *     <Input value={name} onChange={…} />
 *   </Field>
 */
export function Field({
  label,
  hint,
  error,
  required,
  optional,
  className,
  children,
  id: idProp,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  /** Shows "(optional)" after the label. */
  optional?: boolean;
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  const auto = useId();
  const id = idProp ?? auto;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <Ctx.Provider value={{ id, hintId, errorId, invalid: !!error, required }}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <Label htmlFor={id}>
          {label}
          {optional ? <span className="font-normal text-ink-soft"> (optional)</span> : null}
        </Label>
        {children}
        {hint && !error ? (
          <p id={hintId} className="text-xs text-ink-soft">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Ctx.Provider>
  );
}

/** Props a control spreads to join the surrounding Field (no-op outside one). */
export function useFieldControl(props: {
  id?: string;
  'aria-describedby'?: string;
  required?: boolean;
}) {
  const f = useContext(Ctx);
  if (!f) return {};
  const describedBy = [props['aria-describedby'], f.errorId ?? f.hintId].filter(Boolean).join(' ');
  return {
    id: props.id ?? f.id,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': f.invalid || undefined,
    required: props.required ?? f.required,
  };
}

/** Inline form-level error (submit failures). Announced when it appears. */
export function FormError({ children, className }: { children?: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className={cn(
        'rounded-[var(--radius-control)] bg-danger-soft px-3 py-2 text-sm text-danger',
        className,
      )}
    >
      {children}
    </p>
  );
}
