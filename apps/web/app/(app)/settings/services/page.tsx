'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { formatDuration, formatMoney } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  Checkbox,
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
  Textarea,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { ClipboardList, Plus } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import {
  defaultServiceGst,
  gstWords,
  type ServiceGst,
  ServiceGstInputs,
  sacError,
  useSuggestedGst,
} from '@/components/services/service-gst';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';

type Outputs = inferRouterOutputs<AppRouter>;
type Service = Outputs['service']['list'][number];
type TeamMember = Outputs['resource']['list'][number];

// INR is paid through Cashfree; the others through Stripe.
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'] as const;
type Currency = (typeof CURRENCIES)[number];
const CURRENCY_WORDS: Record<Currency, string> = {
  INR: 'Indian rupee (₹)',
  USD: 'US dollar ($)',
  EUR: 'Euro (€)',
  GBP: 'British pound (£)',
};
const asCurrency = (c: string | undefined): Currency =>
  (CURRENCIES as readonly string[]).includes(c ?? '') ? (c as Currency) : 'INR';

function teamWords(s: Service, team: TeamMember[]): string {
  if (s.resourceIds.length === 0) return 'Everyone';
  const names = team.filter((t) => s.resourceIds.includes(t.id)).map((t) => t.name);
  if (names.length === 0) return 'Everyone';
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

export default function ServicesSettingsPage() {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const services = trpc.service.list.useQuery();
  const team = trpc.resource.list.useQuery();
  const locations = trpc.location.list.useQuery();
  const [editing, setEditing] = useState<Service | 'new' | null>(null);

  const remove = trpc.service.remove.useMutation({
    onSuccess: async (_res, vars) => {
      const name = services.data?.find((s) => s.id === vars.id)?.name ?? 'Service';
      await utils.service.list.invalidate();
      toast.success(`${name} removed`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't remove the service.")),
  });

  async function onRemove(s: Service) {
    const ok = await confirm({
      title: `Remove ${s.name}?`,
      body: "People can't book it any more. Bookings already made for it stay as they are.",
      confirmLabel: 'Remove service',
      cancelLabel: 'Keep it',
      tone: 'danger',
    });
    if (ok) remove.mutate({ id: s.id });
  }

  const teamList = team.data ?? [];
  const columns: Column<Service>[] = [
    {
      key: 'name',
      header: 'Service',
      width: '2fr',
      cell: (s) => (
        <span className="block min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{s.name}</span>
            {s.isOnline ? <Badge>Online</Badge> : null}
          </span>
          {s.description ? (
            <span className="block truncate text-sm text-ink-mute">{s.description}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'team',
      header: 'With',
      width: '1.4fr',
      mobileLabel: true,
      cell: (s) => <span className="text-ink-mute">{teamWords(s, teamList)}</span>,
    },
    {
      key: 'duration',
      header: 'Length',
      width: '0.8fr',
      mobileLabel: true,
      cell: (s) => <span className="tabular-nums">{formatDuration(s.durationMin)}</span>,
    },
    {
      key: 'price',
      header: 'Price',
      width: '1.2fr',
      mobileLabel: true,
      cell: (s) => (
        <span className="block">
          <span className="block font-display tabular-nums text-ink">
            {formatMoney(s.priceCents, s.currency, { free: 'Free' })}
          </span>
          {s.currency === 'INR' ? (
            <span className="block text-xs text-ink-soft">{gstWords(s)}</span>
          ) : null}
        </span>
      ),
    },
  ];

  const loadError = services.error ?? team.error;
  const defaultCurrency = asCurrency(locations.data?.[0]?.currency);

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/services"
        memberNote="add, edit or remove services"
        actions={
          isAdmin && services.data?.length ? (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              Add service
            </Button>
          ) : undefined
        }
      />
      {loadError ? (
        <QueryError
          message={errorMessage(loadError)}
          retrying={services.isFetching || team.isFetching}
          onRetry={() => {
            void services.refetch();
            void team.refetch();
          }}
        />
      ) : !services.data || !team.data ? (
        <SkeletonList rows={3} />
      ) : (
        <DataList
          rows={services.data}
          columns={columns}
          rowKey={(s) => s.id}
          rowLabel={(s) => `Edit ${s.name}`}
          caption="Services"
          onRowClick={isAdmin ? (s) => setEditing(s) : undefined}
          actions={
            isAdmin
              ? (s) => (
                  <span className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                      Edit<span className="sr-only"> {s.name}</span>
                    </Button>
                    <Button
                      variant="danger-ghost"
                      size="sm"
                      pending={remove.isPending && remove.variables?.id === s.id}
                      onClick={() => onRemove(s)}
                    >
                      Remove<span className="sr-only"> {s.name}</span>
                    </Button>
                  </span>
                )
              : undefined
          }
          empty={
            <EmptyState
              icon={<ClipboardList />}
              title="No services yet"
              body="Add what people can book: a consultation, a haircut, an hour on court. Each has a length and a price."
              action={
                isAdmin ? (
                  <Button onClick={() => setEditing('new')}>
                    <Plus aria-hidden />
                    Add your first service
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}
      {editing && team.data ? (
        <ServiceDialog
          service={editing === 'new' ? null : editing}
          team={team.data}
          locations={locations.data ?? []}
          defaultCurrency={defaultCurrency}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Page>
  );
}

type Errors = Partial<Record<'name' | 'duration' | 'price' | 'sac', string>>;

/** One dialog per service: details, who offers it, online, GST — one Save. */
function ServiceDialog({
  service,
  team,
  locations,
  defaultCurrency,
  onClose,
}: {
  service: Service | null;
  team: TeamMember[];
  locations: Outputs['location']['list'];
  defaultCurrency: Currency;
  onClose: () => void;
}) {
  const formId = useId();
  const utils = trpc.useUtils();
  const toast = useToast();
  const suggested = useSuggestedGst();

  const initial = useMemo(
    () => ({
      name: service?.name ?? '',
      description: service?.description ?? '',
      duration: String(service?.durationMin ?? 30),
      price: service ? String(service.priceCents / 100) : '',
      currency: service ? asCurrency(service.currency) : defaultCurrency,
      resourceIds: [...(service?.resourceIds ?? [])].sort(),
      isOnline: service?.isOnline ?? false,
    }),
    [service, defaultCurrency],
  );
  const [form, setForm] = useState(initial);
  // GST follows the profession's suggestion until the owner touches it.
  const [gstEdit, setGstEdit] = useState<ServiceGst | null>(
    service
      ? {
          sacCode: service.sacCode ?? '',
          gstRateBps: service.gstRateBps,
          gstExempt: service.gstExempt,
        }
      : null,
  );
  const gst = gstEdit ?? defaultServiceGst(suggested);
  const [errors, setErrors] = useState<Errors>({});
  const refs = {
    name: useRef<HTMLInputElement>(null),
    duration: useRef<HTMLInputElement>(null),
    price: useRef<HTMLInputElement>(null),
  };

  const teamChanged =
    form.resourceIds.length !== initial.resourceIds.length ||
    form.resourceIds.some((id, i) => id !== initial.resourceIds[i]);
  const dirty =
    teamChanged ||
    (gstEdit !== null && !service) ||
    (service !== null &&
      gstEdit !== null &&
      (gstEdit.sacCode !== (service.sacCode ?? '') ||
        gstEdit.gstRateBps !== service.gstRateBps ||
        gstEdit.gstExempt !== service.gstExempt)) ||
    (['name', 'description', 'duration', 'price', 'currency', 'isOnline'] as const).some(
      (k) => form[k] !== initial[k],
    );
  const canClose = useDialogGuard(dirty, onClose);

  const create = trpc.service.create.useMutation();
  const update = trpc.service.update.useMutation();
  const setTeam = trpc.service.setResources.useMutation();
  const pending = create.isPending || update.isPending || setTeam.isPending;
  const submitError = create.error ?? update.error ?? setTeam.error;

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  function validate(): Errors {
    const e: Errors = {};
    if (form.name.trim().length < 2) e.name = 'Give it a name of at least 2 letters.';
    const d = Number(form.duration);
    if (!Number.isInteger(d) || d < 5 || d > 480)
      e.duration = 'Enter whole minutes between 5 and 480.';
    const p = form.price.trim() === '' ? 0 : Number(form.price);
    if (!Number.isFinite(p) || p < 0) e.price = 'Enter a price of 0 or more, like 500.';
    if (form.currency === 'INR') {
      const s = sacError(gst.sacCode);
      if (s) e.sac = s;
    }
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    const first = (['name', 'duration', 'price'] as const).find((k) => e[k]);
    if (first) {
      refs[first].current?.focus();
      return;
    }
    if (e.sac) return;
    create.reset();
    update.reset();
    setTeam.reset();
    const priceCents = Math.round((form.price.trim() === '' ? 0 : Number(form.price)) * 100);
    const gstFields =
      form.currency === 'INR'
        ? {
            sacCode: gst.sacCode.trim() || null,
            gstRateBps: gst.gstRateBps,
            gstExempt: gst.gstExempt,
          }
        : {};
    try {
      if (service) {
        await update.mutateAsync({
          id: service.id,
          name: form.name.trim(),
          description: form.description.trim() || null,
          durationMin: Number(form.duration),
          priceCents,
          currency: form.currency,
          isOnline: form.isOnline,
          ...gstFields,
        });
        if (teamChanged) {
          await setTeam.mutateAsync({ serviceId: service.id, resourceIds: form.resourceIds });
        }
        toast.success(`${form.name.trim()} saved`);
      } else {
        await create.mutateAsync({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          durationMin: Number(form.duration),
          priceCents,
          currency: form.currency,
          resourceIds: form.resourceIds,
          isOnline: form.isOnline,
          ...gstFields,
        });
        toast.success(`${form.name.trim()} added`);
      }
      await utils.service.list.invalidate();
      onClose();
    } catch {
      // Shown below the form via the mutation's error.
    }
  }

  const locationName = (id: string) => locations.find((l) => l.id === id)?.name;
  const manyLocations = locations.length > 1;

  return (
    <Dialog
      open
      onClose={onClose}
      canClose={canClose}
      size="lg"
      title={service ? `Edit ${service.name}` : 'Add a service'}
      footer={
        <>
          <Button variant="outline" onClick={() => canClose() && onClose()}>
            Cancel
          </Button>
          <Button type="submit" form={formId} pending={pending}>
            {service ? 'Save service' : 'Add service'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-6">
        <fieldset className="space-y-4">
          <legend className="sr-only">Details</legend>
          <Field label="Name" error={errors.name} required>
            <Input
              ref={refs.name}
              placeholder="New patient consultation"
              value={form.name}
              onChange={(e) => {
                set('name', e.target.value);
                setErrors((x) => ({ ...x, name: undefined }));
              }}
            />
          </Field>
          <Field label="Description" optional hint="Shown on your booking page under the name.">
            <Textarea
              rows={2}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Length in minutes" error={errors.duration} required>
              <Input
                ref={refs.duration}
                type="number"
                inputMode="numeric"
                min={5}
                max={480}
                step={5}
                value={form.duration}
                onChange={(e) => {
                  set('duration', e.target.value);
                  setErrors((x) => ({ ...x, duration: undefined }));
                }}
              />
            </Field>
            <Field label="Price" error={errors.price} hint="Leave empty if it's free.">
              <Input
                ref={refs.price}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="0"
                value={form.price}
                onChange={(e) => {
                  set('price', e.target.value);
                  setErrors((x) => ({ ...x, price: undefined }));
                }}
              />
            </Field>
            <Field label="Currency">
              <Select
                value={form.currency}
                onChange={(e) => set('currency', e.target.value as Currency)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {CURRENCY_WORDS[c]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-ink">Who offers it</legend>
          <p className="-mt-2 text-xs text-ink-soft">
            Tick the team members who do this. Leave all unticked to offer it with everyone.
          </p>
          {team.length === 0 ? (
            <p className="text-sm text-ink-mute">
              No team members yet. Add them under Team members; until then it's offered with
              everyone.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {team.map((t) => (
                <Checkbox
                  key={t.id}
                  className="min-h-11 sm:min-h-0"
                  label={t.name}
                  description={manyLocations ? locationName(t.locationId) : (t.title ?? undefined)}
                  checked={form.resourceIds.includes(t.id)}
                  onCheckedChange={(on) =>
                    set(
                      'resourceIds',
                      (on
                        ? [...form.resourceIds, t.id]
                        : form.resourceIds.filter((x) => x !== t.id)
                      ).sort(),
                    )
                  }
                />
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-ink">Online</legend>
          <Checkbox
            label="Held online, by video"
            description="Each booking gets a video link: the team member's own meeting room if they've set one, or a new room."
            checked={form.isOnline}
            onCheckedChange={(v) => set('isOnline', v)}
          />
        </fieldset>

        {form.currency === 'INR' ? (
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-ink">GST</legend>
            <ServiceGstInputs
              value={gst}
              sacErrorText={errors.sac}
              onChange={(v) => {
                setGstEdit(v);
                setErrors((x) => ({ ...x, sac: undefined }));
              }}
            />
          </fieldset>
        ) : null}

        <FormError>
          {submitError
            ? setTeam.error && service
              ? `The details were saved, but who offers it wasn't: ${errorMessage(setTeam.error)}`
              : errorMessage(submitError)
            : null}
        </FormError>
      </form>
    </Dialog>
  );
}
