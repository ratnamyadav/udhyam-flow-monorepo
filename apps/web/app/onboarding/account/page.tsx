'use client';

import { env } from '@udyamflow/env/next';
import { Field, Input, Notice, Spinner } from '@udyamflow/ui';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SLUG_RE, slugify, useOnboarding } from '@/components/onboarding/store';
import { StepForm } from '@/components/onboarding/wizard-shell';
import { trpc } from '@/lib/trpc/react';

// What customers will visit — shown in front of the link field so it's clear
// what the address becomes.
const BOOKING_URL_PREFIX = `${(env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com').replace(/^https?:\/\//, '').replace(/\/+$/, '')}/book/`;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function slugProblem(slug: string): string | null {
  if (slug.length < 2) return 'Use at least 2 characters.';
  if (!SLUG_RE.test(slug)) return 'Use lowercase letters, numbers and single dashes.';
  return null;
}

export default function StepAccount() {
  const router = useRouter();
  const { state, patch, markDone, reset } = useOnboarding();
  const created = !!state.organizationId;
  const [errors, setErrors] = useState<{ business?: string; slug?: string }>({});
  const businessRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);

  const debounced = useDebounced(state.slug, 400);
  const checkable = !created && !slugProblem(debounced);
  const check = trpc.onboarding.slugAvailable.useQuery(
    { slug: debounced },
    { enabled: checkable, staleTime: 30_000, retry: false },
  );
  const settled = debounced === state.slug && !check.isFetching;
  const taken = settled && check.data?.available === false;
  const suggestion = taken ? check.data?.suggestion : null;

  function onBusiness(value: string) {
    // Keep following the name until the owner edits the link themselves.
    patch(
      state.slugEdited
        ? { business: value }
        : { business: value, slug: slugify(value), slugError: undefined },
    );
    if (errors.business) setErrors((e) => ({ ...e, business: undefined }));
  }

  function onSlug(value: string) {
    const next = value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+/, '')
      .slice(0, 60);
    // Clearing the field hands it back to the business name.
    patch({ slug: next, slugEdited: next.length > 0, slugError: undefined });
    if (errors.slug) setErrors((e) => ({ ...e, slug: undefined }));
  }

  function submit() {
    if (created) {
      router.push('/onboarding/template');
      return;
    }
    const slug = slugify(state.slug);
    const next = {
      business: state.business.trim().length < 2 ? 'Enter your business name.' : undefined,
      slug: slugProblem(slug) ?? (taken ? 'This booking link is taken.' : undefined),
    };
    setErrors(next);
    if (next.business) return businessRef.current?.focus();
    if (next.slug) return slugRef.current?.focus();
    markDone('account', { slug, business: state.business.trim() });
    router.push('/onboarding/template');
  }

  const slugError =
    errors.slug ?? state.slugError ?? (taken ? 'This booking link is taken.' : undefined);

  let status: React.ReactNode = 'Lowercase letters, numbers and dashes.';
  if (!created && !slugProblem(state.slug)) {
    if (!settled) {
      status = (
        <span className="inline-flex items-center gap-1.5">
          <Spinner className="size-3" /> Checking
        </span>
      );
    } else if (check.data?.available) {
      status = (
        <span className="inline-flex items-center gap-1.5 font-medium text-success">
          <Check aria-hidden className="size-3.5" /> Available
        </span>
      );
    } else if (check.isError) {
      status =
        "We couldn't check this link right now. We'll check again when you create the workspace.";
    }
  }

  return (
    <StepForm
      step="account"
      title="Name your business"
      subtitle="Customers see this name on your booking page. The booking link is the address you share."
      onSubmit={submit}
    >
      {created ? (
        <Notice
          className="mb-6"
          title={`You've already created ${state.business || 'this workspace'}`}
          action={
            <button
              type="button"
              onClick={reset}
              className="min-h-11 text-sm font-medium text-ink underline underline-offset-4 sm:min-h-9"
            >
              Set up another
            </button>
          }
        >
          Change its name and link later in Settings.
        </Notice>
      ) : null}
      <fieldset disabled={created} className="grid max-w-lg gap-6">
        <Field label="Business name" error={errors.business}>
          <Input
            ref={businessRef}
            name="business"
            autoComplete="organization"
            autoFocus={!created}
            value={state.business}
            onChange={(e) => onBusiness(e.target.value)}
            placeholder="e.g. Sahyadri Physio"
          />
        </Field>
        <Field
          label="Booking link"
          error={
            slugError ? (
              <span aria-live="polite">
                {slugError}
                {suggestion ? (
                  <>
                    {' '}
                    Try{' '}
                    <button
                      type="button"
                      onClick={() => {
                        onSlug(suggestion);
                        slugRef.current?.focus();
                      }}
                      className="font-semibold text-ink underline underline-offset-2"
                    >
                      {suggestion}
                    </button>
                  </>
                ) : null}
              </span>
            ) : undefined
          }
          hint={<span aria-live="polite">{status}</span>}
        >
          <div className="flex min-w-0 items-stretch overflow-hidden rounded-[var(--radius-control)] border border-border-strong bg-surface focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus has-[[aria-invalid=true]]:border-danger">
            <span className="hidden shrink-0 items-center border-r border-border bg-surface-mute px-3 text-sm text-ink-mute sm:flex">
              {BOOKING_URL_PREFIX}
            </span>
            <Input
              ref={slugRef}
              name="slug"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={state.slug}
              onChange={(e) => onSlug(e.target.value)}
              onBlur={() => state.slug && patch({ slug: slugify(state.slug) })}
              className="min-w-0 flex-1 rounded-none border-0 outline-none focus-visible:outline-none"
            />
          </div>
          <p className="truncate text-xs text-ink-soft sm:hidden">
            {BOOKING_URL_PREFIX}
            <span className="text-ink">{state.slug || 'your-link'}</span>
          </p>
        </Field>
      </fieldset>
    </StepForm>
  );
}
