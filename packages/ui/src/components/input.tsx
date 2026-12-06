'use client';

import type { InputHTMLAttributes, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '../cn';
import { useFieldControl } from './field';

// 16px on phones so iOS Safari doesn't zoom into the field on focus.
export const controlClass =
  'w-full rounded-[var(--radius-control)] border border-border-strong bg-surface px-3 text-base text-ink sm:text-sm ' +
  'placeholder:text-ink-soft disabled:cursor-not-allowed disabled:bg-surface-mute disabled:opacity-70 ' +
  'aria-[invalid=true]:border-danger aria-[invalid=true]:outline-danger';

export function Input({
  className,
  ref,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const field = useFieldControl(props);
  return (
    <input
      ref={ref}
      className={cn(controlClass, 'h-11 sm:h-10', className)}
      {...props}
      {...field}
    />
  );
}

export function Textarea({
  className,
  ref,
  rows = 3,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  const field = useFieldControl(props);
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(controlClass, 'min-h-20 py-2 leading-normal', className)}
      {...props}
      {...field}
    />
  );
}

export function Select({
  className,
  ref,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  const field = useFieldControl(props);
  return (
    <select
      ref={ref}
      className={cn(
        controlClass,
        'h-11 appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-9 sm:h-10',
        "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235E6386' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]",
        className,
      )}
      {...props}
      {...field}
    >
      {children}
    </select>
  );
}
