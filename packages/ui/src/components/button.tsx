import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes, Ref } from 'react';
import { cn } from '../cn';
import { Spinner } from './spinner';

// Exported so links can look like buttons without nesting <button> in <a>.
export const buttonVariants = cva(
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium transition-[background-color,color,border-color,opacity] duration-[var(--duration-fast)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-ink text-surface hover:bg-ink/88',
        brand: 'bg-brand text-on-brand hover:brightness-95',
        accent: 'bg-accent text-accent-fg hover:opacity-90',
        outline: 'border border-border-strong bg-surface text-ink hover:bg-surface-mute',
        ghost: 'text-ink-mute hover:bg-surface-mute hover:text-ink',
        danger: 'bg-danger text-surface hover:bg-danger/90',
        'danger-ghost': 'text-danger hover:bg-danger-soft',
        link: 'h-auto px-0 text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink',
      },
      size: {
        sm: 'h-9 px-3 text-sm pointer-coarse:h-11',
        md: 'h-11 px-4 text-sm sm:h-10 pointer-coarse:h-11',
        lg: 'h-12 px-5 text-base',
        icon: 'size-10 p-0 pointer-coarse:size-11',
        'icon-sm': 'size-9 p-0 pointer-coarse:size-11',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    ref?: Ref<HTMLButtonElement>;
    /** Shows a spinner, keeps the label, and blocks repeat clicks. */
    pending?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  pending,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}
