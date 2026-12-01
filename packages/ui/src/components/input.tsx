import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../cn';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        // 16px on phones so iOS Safari doesn't zoom into the field on focus.
        'flex h-10 w-full rounded-md border border-border bg-surface px-3 py-2 text-base sm:text-sm text-ink',
        'placeholder:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-mute',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
