import type { LabelHTMLAttributes, Ref } from 'react';
import { cn } from '../cn';

export function Label({
  className,
  ref,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement> & { ref?: Ref<HTMLLabelElement> }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: consumers pass htmlFor
    <label ref={ref} className={cn('text-sm font-medium text-ink', className)} {...props} />
  );
}
