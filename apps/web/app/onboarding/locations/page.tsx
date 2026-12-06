'use client';

import { authClient } from '@udyamflow/auth/client';
import { formatZone } from '@udyamflow/tokens';
import { Button, Field, Input, Select } from '@udyamflow/ui';
import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { type OnboardingState, useOnboarding } from '@/components/onboarding/store';
import { TimezoneSelect } from '@/components/onboarding/timezone-select';
import { StepForm } from '@/components/onboarding/wizard-shell';
import { errorCode, errorMessage } from '@/lib/errors';
import { defaultCurrencyFor } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';

type SavedLocation = OnboardingState['locations'][number];

const MIN_NAME = 2;
const CURRENCY_LABEL = { INR: 'Indian rupees (₹)', USD: 'US dollars ($)' } as const;
const CURRENCY_SHORT = { INR: 'rupees', USD: 'dollars' } as const;

export default function StepLocations() {
  const router = useRouter();
  const { state, patch } = useOnboarding();
  const createOrg = trpc.onboarding.createOrganization.useMutation();
  const created = !!state.organizationId;
  const draft = state.locationDraft;
  const locations = state.locations;
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const setDraft = (p: Partial<typeof draft>) => patch({ locationDraft: { ...draft, ...p } });

  function draftToLocation(): SavedLocation {
    return {
      id: crypto.randomUUID(),
      name: draft.name.trim(),
      address: draft.address.trim() || undefined,
      timezone: draft.timezone,
      currency: draft.currency,
    };
  }

  function clearDraft() {
    // Next location most likely shares the zone and currency.
    patch({ locationDraft: { ...draft, name: '', address: '' } });
  }

  function addAnother() {
    if (draft.name.trim().length < MIN_NAME) {
      setNameError('Enter a name for this location first.');
      nameRef.current?.focus();
      return;
    }
    setNameError(null);
    patch({
      locations: [...locations, draftToLocation()],
      locationDraft: { ...draft, name: '', address: '' },
    });
    nameRef.current?.focus();
  }

  async function submit() {
    setError(null);
    if (created) {
      // Already created (the owner came back from Ready): don't make a second one.
      router.push('/onboarding/ready');
      return;
    }

    const typed = draft.name.trim();
    if (
      (typed.length > 0 && typed.length < MIN_NAME) ||
      (typed.length === 0 && !locations.length)
    ) {
      setNameError(
        typed.length === 0
          ? 'Enter the name of the place you take bookings.'
          : `Use at least ${MIN_NAME} characters.`,
      );
      nameRef.current?.focus();
      return;
    }
    setNameError(null);
    const all = typed ? [...locations, draftToLocation()] : locations;

    try {
      // One atomic call: org + owner membership + settings + brand + locations.
      // The server also makes it the active org on this session.
      const { organizationId } = await createOrg.mutateAsync({
        name: state.business.trim(),
        slug: state.slug,
        templateId: state.templateId,
        brand: {
          accent: state.accent,
          accentSoft: state.accentSoft,
          accentInk: state.accentInk,
          radius: state.radius,
          fontDisplay: state.fontDisplay,
          logoText: state.logoText.slice(0, 4) || undefined,
        },
        locations: all.map((l) => ({
          name: l.name.trim(),
          address: l.address,
          timezone: l.timezone,
          currency: l.currency,
        })),
      });

      patch({ organizationId, locations: all });
      clearDraft();

      // Refresh the client session cache so the new org shows as active.
      // Harmless if it fails — the server already activated it.
      const active = await authClient.organization
        .setActive({ organizationId })
        .catch((err: unknown) => ({ error: err }));
      if (active.error) console.warn('organization.setActive failed', active.error);

      router.push('/onboarding/ready');
    } catch (e) {
      // Booking link taken since step 1: fix it where it was typed.
      if (errorCode(e) === 'CONFLICT') {
        patch({
          slugError: 'Someone took this booking link a moment ago.',
          slugEdited: true,
        });
        router.push('/onboarding/account');
        return;
      }
      setError(errorMessage(e, "We couldn't create your workspace. Try again."));
    }
  }

  return (
    <StepForm
      step="locations"
      title="Where do you take bookings?"
      subtitle="Add the place customers come to, or an online practice. Each location has its own timezone, currency, team and hours."
      submitLabel={created ? 'Continue' : 'Create workspace'}
      pending={createOrg.isPending}
      error={error}
      onSubmit={submit}
    >
      {locations.length ? (
        <ul className="mb-6 max-w-lg divide-y divide-border rounded-[var(--radius-container)] border border-border bg-surface">
          {locations.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{l.name}</p>
                <p className="truncate text-sm text-ink-mute">
                  {[l.address, formatZone(l.timezone), CURRENCY_SHORT[l.currency]]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
              {created ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${l.name}`}
                  onClick={() => patch({ locations: locations.filter((x) => x.id !== l.id) })}
                >
                  <X aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {created ? (
        <p className="text-base text-ink-mute">
          Your workspace is created. Add more locations later in Settings.
        </p>
      ) : (
        <fieldset className="max-w-lg space-y-5">
          <legend className="mb-4 font-display text-lg font-semibold text-ink">
            {locations.length ? 'Another location' : 'Your location'}
            {locations.length ? (
              <span className="font-sans text-sm font-normal text-ink-soft"> (optional)</span>
            ) : null}
          </legend>
          <Field
            label="Name"
            error={nameError ?? undefined}
            hint="As customers know it, e.g. Baner or Main branch."
          >
            <Input
              ref={nameRef}
              name="location-name"
              value={draft.name}
              onChange={(e) => {
                setDraft({ name: e.target.value });
                if (nameError) setNameError(null);
              }}
              placeholder="e.g. Baner"
            />
          </Field>
          <Field label="Address" optional hint="Shown on your booking page.">
            <Input
              name="location-address"
              autoComplete="street-address"
              value={draft.address}
              onChange={(e) => setDraft({ address: e.target.value })}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_200px]">
            <Field label="Timezone">
              <TimezoneSelect
                name="location-timezone"
                value={draft.timezone}
                onChange={(timezone) =>
                  setDraft({ timezone, currency: defaultCurrencyFor(timezone) })
                }
              />
            </Field>
            <Field label="Prices in">
              <Select
                name="location-currency"
                value={draft.currency}
                onChange={(e) => setDraft({ currency: e.target.value as 'USD' | 'INR' })}
              >
                <option value="INR">{CURRENCY_LABEL.INR}</option>
                <option value="USD">{CURRENCY_LABEL.USD}</option>
              </Select>
            </Field>
          </div>
          <Button type="button" variant="outline" onClick={addAnother}>
            <Plus aria-hidden />
            Add another location
          </Button>
        </fieldset>
      )}
    </StepForm>
  );
}
