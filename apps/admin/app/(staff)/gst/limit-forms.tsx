'use client';

import { Button, Field, Input, useToast } from '@udyamflow/ui';
import { useActionState, useEffect, useId } from 'react';
import { setPlatformTurnoverLimit, setStoreTurnoverLimit } from './actions';
import { IDLE, type LimitFormState } from './limit-state';

function useSavedToast(state: LimitFormState) {
  const toast = useToast();
  useEffect(() => {
    if (state.status === 'saved') toast.success(state.message);
  }, [state, toast]);
}

// One store's own limit. Pending, error and "Saved" stay on this row.
export function StoreLimitForm({
  organizationId,
  storeName,
  rupees,
}: {
  organizationId: string;
  storeName: string;
  /** Current own limit in rupees, or '' for the default. */
  rupees: string;
}) {
  const [state, action, pending] = useActionState(setStoreTurnoverLimit, IDLE);
  useSavedToast(state);
  const id = useId();
  const error = state.status === 'error' ? state.error : null;

  return (
    <form action={action} className="flex w-72 max-w-full flex-col gap-1 md:w-64">
      <input type="hidden" name="organizationId" value={organizationId} />
      <div className="flex items-center gap-2">
        <Input
          name="limit"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Default"
          aria-label={`Own limit for ${storeName}, in rupees`}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-msg`}
          defaultValue={state.status === 'error' ? state.value : rupees}
          className="min-w-0 flex-1 tabular-nums"
        />
        <Button type="submit" variant="outline" pending={pending}>
          Save
        </Button>
      </div>
      <p
        id={`${id}-msg`}
        role={error ? 'alert' : 'status'}
        className={error ? 'text-xs font-medium text-danger' : 'text-xs text-success'}
      >
        {error ?? (state.status === 'saved' && !pending ? 'Saved' : '')}
      </p>
    </form>
  );
}

export function PlatformLimitForm({ rupees }: { rupees: string }) {
  const [state, action, pending] = useActionState(setPlatformTurnoverLimit, IDLE);
  useSavedToast(state);

  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <Field
        label="Default limit in rupees"
        hint="Leave empty for the statutory ₹20 lakh."
        error={state.status === 'error' ? state.error : undefined}
        className="sm:w-72"
      >
        <Input
          name="limit"
          inputMode="decimal"
          autoComplete="off"
          placeholder="2000000"
          defaultValue={state.status === 'error' ? state.value : rupees}
          className="tabular-nums"
        />
      </Field>
      <Button type="submit" pending={pending} className="sm:mt-7">
        Save default
      </Button>
    </form>
  );
}
