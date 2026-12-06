'use client';

import { formatMoney, type TenantTheme } from '@udyamflow/tokens';
import { Button, Field, FormError, Input } from '@udyamflow/ui';
import { useRef, useState } from 'react';
import { RadioCard, RadioGroup } from '@/components/booking/radio';
import { errorMessage } from '@/lib/errors';
import { phoneDigits } from '@/lib/phone';
import { trpc } from '@/lib/trpc/react';
import { formatCadence } from './format';

type PublicPlan = {
  id: string;
  name: string;
  description: string | null;
  amountCents: number;
  currency: string;
  interval: string;
  intervalCount: number;
  sessionsPerCycle: number | null;
};

type Errors = Partial<Record<'name' | 'email' | 'phone', string>>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function MembershipSignup({
  orgSlug,
  plans,
  locale,
}: {
  orgSlug: string;
  /** Kept for existing callers; colours come from the page's CSS variables. */
  theme?: TenantTheme;
  plans: PublicPlan[];
  locale?: string;
}) {
  const [planId, setPlanId] = useState(plans[0]?.id ?? '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const refs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLInputElement>(null),
  };
  const subscribe = trpc.membership.subscribe.useMutation();
  const plan = plans.find((p) => p.id === planId) ?? null;
  const payable = plan?.currency.toUpperCase() === 'INR';
  const price = (p: PublicPlan) =>
    `${formatMoney(p.amountCents, p.currency, { locale })} ${formatCadence(p.interval, p.intervalCount)}`;

  function validate(): Errors {
    const e: Errors = {};
    if (name.trim().length < 2) e.name = 'Enter your name.';
    if (!EMAIL_RE.test(email.trim())) e.email = 'Enter your email, like name@example.com.';
    if (phoneDigits(phone) < 10) e.phone = 'Enter your 10-digit mobile number.';
    return e;
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setError(null);
    const e = validate();
    setErrors(e);
    const first = (['name', 'email', 'phone'] as const).find((k) => e[k]);
    if (first) {
      refs[first].current?.focus();
      return;
    }
    if (!plan) return;
    if (!payable) {
      setError(`${plan.name} can’t be bought online. Ask the business how to join.`);
      return;
    }
    try {
      const res = await subscribe.mutateAsync({
        orgSlug,
        planId: plan.id,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
      });
      setLeaving(true);
      window.location.href = res.authorizationUrl;
    } catch (err) {
      setError(errorMessage(err, 'Sign-up didn’t go through. Try again.'));
    }
  }

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_360px]">
      <section aria-labelledby="plans-title" className="min-w-0">
        <h2 id="plans-title" className="mb-2 text-base font-semibold text-ink">
          Choose a plan
        </h2>
        <RadioGroup labelledBy="plans-title" className="grid content-start gap-3 sm:grid-cols-2">
          {plans.map((p) => (
            <RadioCard
              key={p.id}
              checked={p.id === planId}
              tabbable={p.id === planId}
              onSelect={() => setPlanId(p.id)}
              className="items-start"
            >
              <span className="block text-base font-medium text-ink">{p.name}</span>
              <span className="mt-1 block font-display text-xl font-semibold text-ink tabular-nums">
                {price(p)}
              </span>
              {p.sessionsPerCycle ? (
                <span className="mt-1 block text-sm text-ink-mute">
                  {p.sessionsPerCycle} session{p.sessionsPerCycle === 1 ? '' : 's'} each{' '}
                  {p.intervalCount > 1 ? `${p.intervalCount} ${p.interval}s` : p.interval}
                </span>
              ) : null}
              {p.description ? (
                <span className="mt-2 block whitespace-pre-line text-sm leading-relaxed text-ink-mute">
                  {p.description}
                </span>
              ) : null}
            </RadioCard>
          ))}
        </RadioGroup>
      </section>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-labelledby="details-title"
        className="grid h-fit gap-3 rounded-[var(--radius-container)] border border-border bg-surface p-5"
      >
        <h2 id="details-title" className="text-base font-semibold text-ink">
          Your details
        </h2>
        <Field label="Name" error={errors.name} required>
          <Input
            ref={refs.name}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Email" error={errors.email} required>
          <Input
            ref={refs.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field
          label="Mobile number"
          error={errors.phone}
          hint="Use the number linked to your bank or UPI app. Payment alerts go here."
          required
        >
          <Input
            ref={refs.phone}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <p className="text-sm text-ink-soft">Your details go only to this business.</p>
        <FormError>{error}</FormError>
        <Button
          type="submit"
          variant="accent"
          size="lg"
          pending={subscribe.isPending || leaving}
          className="w-full"
        >
          {plan ? `Join for ${price(plan)}` : 'Join'}
        </Button>
        <p className="text-sm leading-relaxed text-ink-mute">
          Next, you’ll approve automatic payments on Cashfree’s secure page. The same amount is paid
          each time until you cancel.
        </p>
      </form>
    </div>
  );
}
