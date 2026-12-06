'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../cn';

/** A value people copy (booking link, webhook URL) with a copy button. */
export function CopyField({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      className={cn(
        'flex min-w-0 items-stretch overflow-hidden rounded-[var(--radius-control)] border border-border-strong bg-surface',
        className,
      )}
    >
      <input
        readOnly
        value={value}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-ink outline-none"
      />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {}
        }}
        className="flex shrink-0 items-center gap-1.5 border-l border-border px-3 text-sm font-medium text-ink hover:bg-surface-mute"
      >
        {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}
