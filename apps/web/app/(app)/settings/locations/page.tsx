'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { formatZone } from '@udyamflow/tokens';
import {
  Button,
  type Column,
  DataList,
  Dialog,
  EmptyState,
  Field,
  FormError,
  Input,
  Page,
  QueryError,
  Select,
  SkeletonList,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { MapPin, Plus } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import {
  browserTimezone,
  CURRENCIES,
  type Currency,
  defaultCurrencyFor,
  timezoneOptions,
} from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';

type Location = inferRouterOutputs<AppRouter>['location']['list'][number];

const CURRENCY_WORDS: Record<Currency, string> = {
  INR: 'Indian rupee (₹)',
  USD: 'US dollar ($)',
};

// "Kolkata (India time)": the city people recognise, then the friendly zone.
const zoneLabel = (tz: string) =>
  `${(tz.split('/').pop() ?? tz).replace(/_/g, ' ')} (${formatZone(tz)})`;

export default function LocationsSettingsPage() {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const list = trpc.location.list.useQuery();
  const [editing, setEditing] = useState<Location | 'new' | null>(null);

  const remove = trpc.location.remove.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.location.list.invalidate();
      const name = list.data?.find((l) => l.id === vars.id)?.name ?? 'Location';
      toast.success(`${name} removed`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't remove the location.")),
  });

  async function onRemove(l: Location) {
    const ok = await confirm({
      title: `Remove ${l.name}?`,
      body: 'It stops taking bookings straight away and its UdyamFlow plan is cancelled. Past bookings are kept; its team members are archived. Locations with bookings still to come can’t be removed.',
      confirmLabel: 'Remove location',
      cancelLabel: 'Keep it',
      tone: 'danger',
    });
    if (ok) remove.mutate({ id: l.id });
  }

  const columns: Column<Location>[] = [
    {
      key: 'name',
      header: 'Location',
      cell: (l) => (
        <span className="block min-w-0">
          <span className="block font-medium text-ink">{l.name}</span>
          {l.address ? (
            <span className="block truncate text-sm text-ink-mute">{l.address}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'tz',
      header: 'Time zone',
      mobileLabel: true,
      cell: (l) => <span className="text-ink-mute">{zoneLabel(l.timezone)}</span>,
    },
    {
      key: 'currency',
      header: 'Currency',
      mobileLabel: true,
      cell: (l) => CURRENCY_WORDS[l.currency as Currency] ?? l.currency,
    },
  ];

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/locations"
        memberNote="add, edit or remove locations"
        actions={
          isAdmin && list.data?.length ? (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              Add location
            </Button>
          ) : undefined
        }
      />
      {list.error ? (
        <QueryError
          message={errorMessage(list.error)}
          retrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : !list.data ? (
        <SkeletonList rows={2} />
      ) : (
        <DataList
          rows={list.data}
          columns={columns}
          rowKey={(l) => l.id}
          rowLabel={(l) => l.name}
          caption="Locations"
          actions={
            isAdmin && list.data.length > 1
              ? (l) => (
                  <span className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(l)}>
                      Edit<span className="sr-only"> {l.name}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      pending={remove.isPending && remove.variables?.id === l.id}
                      onClick={() => onRemove(l)}
                    >
                      Remove<span className="sr-only"> {l.name}</span>
                    </Button>
                  </span>
                )
              : undefined
          }
          empty={
            <EmptyState
              icon={<MapPin />}
              title="No locations yet"
              body="Add where you see people. Each location has its own time zone, team and booking hours."
              action={
                isAdmin ? (
                  <Button onClick={() => setEditing('new')}>
                    <Plus aria-hidden />
                    Add your first location
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}
      {editing ? (
        <LocationDialog
          location={editing === 'new' ? null : editing}
          existingZones={(list.data ?? []).map((l) => l.timezone)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Page>
  );
}

function LocationDialog({
  location,
  existingZones,
  onClose,
}: {
  location: Location | null;
  existingZones: string[];
  onClose: () => void;
}) {
  const formId = useId();
  const utils = trpc.useUtils();
  const toast = useToast();
  const initialTz = useMemo(() => location?.timezone ?? browserTimezone(), [location]);
  const initial = {
    name: location?.name ?? '',
    address: location?.address ?? '',
    timezone: initialTz,
    currency: (location?.currency as Currency) ?? defaultCurrencyFor(initialTz),
  };
  const [form, setForm] = useState(initial);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const zones = useMemo(
    () => timezoneOptions(initialTz, ...existingZones),
    [initialTz, existingZones],
  );
  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some(
    (k) => initial[k] !== form[k],
  );
  const canClose = useDialogGuard(dirty, onClose);

  const done = async (words: string) => {
    await utils.location.list.invalidate();
    toast.success(words);
    onClose();
  };
  const create = trpc.location.create.useMutation({
    onSuccess: () => done(`${form.name.trim()} added`),
  });
  const update = trpc.location.update.useMutation({
    onSuccess: () => done('Location saved'),
  });
  const mutation = location ? update : create;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      setNameError('Give it a name of at least 2 letters, like "Powai Clinic".');
      nameRef.current?.focus();
      return;
    }
    if (location) {
      update.mutate({
        id: location.id,
        name: form.name.trim(),
        address: form.address.trim() || null,
        timezone: form.timezone,
        currency: form.currency,
      });
    } else {
      create.mutate({
        name: form.name.trim(),
        address: form.address.trim() || undefined,
        timezone: form.timezone,
        currency: form.currency,
      });
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      canClose={canClose}
      title={location ? `Edit ${location.name}` : 'Add a location'}
      footer={
        <>
          <Button variant="outline" onClick={() => canClose() && onClose()}>
            Cancel
          </Button>
          <Button type="submit" form={formId} pending={mutation.isPending}>
            {location ? 'Save location' : 'Add location'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        <Field label="Name" error={nameError} required>
          <Input
            ref={nameRef}
            placeholder="Powai Clinic"
            value={form.name}
            onChange={(e) => {
              setForm((f) => ({ ...f, name: e.target.value }));
              setNameError(null);
            }}
          />
        </Field>
        <Field label="Address" optional hint="Shown on the booking page and in confirmations.">
          <Input
            autoComplete="street-address"
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />
        </Field>
        <Field
          label="Time zone"
          hint={
            location ? 'Changing it moves future opening hours, not existing bookings.' : undefined
          }
        >
          <Select
            value={form.timezone}
            onChange={(e) => {
              const tz = e.target.value;
              setForm((f) => ({
                ...f,
                timezone: tz,
                currency: location ? f.currency : defaultCurrencyFor(tz),
              }));
            }}
          >
            {zones.map((tz) => (
              <option key={tz} value={tz}>
                {zoneLabel(tz)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency" hint="Prices and payments at this location use it.">
          <Select
            value={form.currency}
            onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value as Currency }))}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {CURRENCY_WORDS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <FormError>{mutation.error ? errorMessage(mutation.error) : null}</FormError>
      </form>
    </Dialog>
  );
}
