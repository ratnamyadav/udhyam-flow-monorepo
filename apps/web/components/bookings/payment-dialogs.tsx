'use client';

import { formatMoney } from '@udyamflow/tokens';
import { Button, cn, Dialog, Field, FormError, Input, useToast } from '@udyamflow/ui';
import { Banknote, CircleEllipsis, CreditCard, Smartphone } from 'lucide-react';
import { type KeyboardEvent, useId, useRef, useState } from 'react';
import { refundableCents } from '@/lib/booking-status';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

type PayBooking = {
  id: string;
  customerName: string;
  amountCents: number | null;
  refundedCents: number;
  currency: string | null;
  status: string;
  paymentStatus: string;
  paymentProvider: string | null;
  slotStart: Date;
  slotEnd: Date;
};

const METHODS = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'upi', label: 'UPI', icon: Smartphone },
  { value: 'card', label: 'Card', icon: CreditCard },
  { value: 'other', label: 'Other', icon: CircleEllipsis },
] as const;
type Method = (typeof METHODS)[number]['value'];

const METHOD_WORDS: Record<Method, string> = {
  cash: 'in cash',
  upi: 'by UPI',
  card: 'by card',
  other: 'at the desk',
};

/** Money taken at the desk: pick how, then confirm the amount. */
export function TakePaymentDialog({
  booking,
  open,
  onClose,
}: {
  booking: PayBooking;
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const [method, setMethod] = useState<Method>('cash');
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const undo = trpc.booking.undoMarkPaid.useMutation({
    onSuccess: async () => {
      await utils.booking.invalidate();
      toast.success('Payment removed. The booking is unpaid again');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const markPaid = trpc.booking.markPaid.useMutation({
    onSuccess: async () => {
      await utils.booking.invalidate();
      toast.success(`Payment recorded: ${amount} ${METHOD_WORDS[method]}`, {
        action: { label: 'Undo', onClick: () => undo.mutate({ id: booking.id }) },
      });
      onClose();
    },
  });
  const amount = formatMoney(booking.amountCents ?? 0, booking.currency ?? 'INR');

  const onKeyDown = (e: KeyboardEvent) => {
    const i = METHODS.findIndex((m) => m.value === method);
    let n = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % METHODS.length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + METHODS.length) % METHODS.length;
    if (n < 0) return;
    e.preventDefault();
    setMethod(METHODS[n]!.value);
    refs.current[n]?.focus();
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        markPaid.reset();
        onClose();
      }}
      size="sm"
      title="Take payment"
      description={`${booking.customerName} owes ${amount}.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Not now
          </Button>
          <Button
            pending={markPaid.isPending}
            onClick={() => markPaid.mutate({ id: booking.id, method })}
          >
            Record {amount} {METHOD_WORDS[method]}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm font-medium text-ink">How did they pay?</p>
        <div
          role="radiogroup"
          aria-label="How did they pay?"
          onKeyDown={onKeyDown}
          className="grid grid-cols-2 gap-2"
        >
          {METHODS.map((m, i) => {
            const on = m.value === method;
            const Icon = m.icon;
            return (
              // biome-ignore lint/a11y/useSemanticElements: styled radio with roving focus
              <button
                key={m.value}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => setMethod(m.value)}
                className={cn(
                  'flex h-12 items-center gap-2.5 rounded-[var(--radius-control)] border px-3 text-sm font-medium',
                  on
                    ? 'border-ink bg-surface-mute text-ink ring-1 ring-ink'
                    : 'border-border-strong bg-surface text-ink-mute hover:text-ink',
                )}
              >
                <Icon aria-hidden className="size-4" />
                {m.label}
              </button>
            );
          })}
        </div>
        <p className="text-sm text-ink-mute">
          This only records the payment. If they later pay online too, that payment is refunded
          automatically.
        </p>
        <FormError>{markPaid.error ? errorMessage(markPaid.error) : null}</FormError>
      </div>
    </Dialog>
  );
}

/** Refund through the gateway that took the payment: full by default, or part. */
export function RefundDialog({
  booking,
  open,
  onClose,
}: {
  booking: PayBooking;
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const id = useId();
  const currency = booking.currency ?? 'INR';
  const max = refundableCents(booking) ?? 0;
  const [mode, setMode] = useState<'full' | 'part'>('full');
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refund = trpc.payment.refund.useMutation({
    onSuccess: async (res) => {
      await utils.booking.invalidate();
      await utils.payment.listRefunds.invalidate({ bookingId: booking.id });
      toast.success(
        res.pending
          ? `Refund of ${formatMoney(cents ?? max, currency)} requested. It shows as refunded once the gateway confirms.`
          : `Refunded ${formatMoney(cents ?? max, currency)}`,
      );
      close();
    },
  });

  const parsed = Number(value.replace(/,/g, '').trim());
  const cents = mode === 'full' ? max : Number.isFinite(parsed) ? Math.round(parsed * 100) : null;

  function close() {
    setMode('full');
    setValue('');
    setFieldError(null);
    refund.reset();
    onClose();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === 'part') {
      if (!value.trim() || !Number.isFinite(parsed) || parsed <= 0) {
        setFieldError('Enter an amount above zero.');
        inputRef.current?.focus();
        return;
      }
      if (cents !== null && cents > max) {
        setFieldError(`You can refund at most ${formatMoney(max, currency)}.`);
        inputRef.current?.focus();
        return;
      }
    }
    refund.mutate({
      bookingId: booking.id,
      amountCents: mode === 'full' ? undefined : (cents ?? undefined),
    });
  }

  const label =
    cents && cents > 0 && cents <= max ? `Refund ${formatMoney(cents, currency)}` : 'Refund';

  return (
    <Dialog
      open={open}
      onClose={close}
      size="sm"
      title={`Refund ${booking.customerName}`}
      description={`Up to ${formatMoney(max, currency)} can be refunded. It goes back the way they paid.`}
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Don't refund
          </Button>
          <Button type="submit" form={id} variant="danger" pending={refund.isPending}>
            {label}
          </Button>
        </>
      }
    >
      <form id={id} noValidate onSubmit={submit} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-ink">How much?</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border border-border-strong px-3 has-[:checked]:border-ink has-[:checked]:ring-1 has-[:checked]:ring-ink">
            <input
              type="radio"
              name={`${id}-mode`}
              checked={mode === 'full'}
              onChange={() => {
                setMode('full');
                setFieldError(null);
              }}
              className="size-4 accent-[var(--color-ink)]"
            />
            <span className="text-sm text-ink">
              Full refund, <span className="font-semibold">{formatMoney(max, currency)}</span>
            </span>
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border border-border-strong px-3 has-[:checked]:border-ink has-[:checked]:ring-1 has-[:checked]:ring-ink">
            <input
              type="radio"
              name={`${id}-mode`}
              checked={mode === 'part'}
              onChange={() => {
                setMode('part');
                requestAnimationFrame(() => inputRef.current?.focus());
              }}
              className="size-4 accent-[var(--color-ink)]"
            />
            <span className="text-sm text-ink">Part of it</span>
          </label>
        </fieldset>
        {mode === 'part' ? (
          <Field
            label={`Amount (${currency})`}
            error={fieldError}
            hint={`Most you can refund: ${formatMoney(max, currency)}`}
          >
            <Input
              ref={inputRef}
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setFieldError(null);
              }}
            />
          </Field>
        ) : null}
        <FormError>{refund.error ? errorMessage(refund.error) : null}</FormError>
      </form>
    </Dialog>
  );
}
