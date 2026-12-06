'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { formatDate, formatMoney, type StatusTone } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  type Column,
  CopyField,
  DataList,
  Dialog,
  EmptyState,
  Field,
  FormError,
  Input,
  Notice,
  Page,
  QueryError,
  Section,
  Select,
  Skeleton,
  SkeletonList,
  Textarea,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { Plus, Repeat, Users } from 'lucide-react';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';

type Outputs = inferRouterOutputs<AppRouter>['membership'];
type Plan = Outputs['listPlans'][number];
type Subscription = Outputs['listSubscriptions'][number];
type Interval = 'week' | 'month' | 'year';

const TERMINAL = new Set(['cancelled', 'completed', 'expired', 'failed']);

// Membership statuses in words.
const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  initialized: { label: 'Waiting for customer', tone: 'neutral' },
  pending_approval: { label: 'Waiting for bank approval', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
  on_hold: { label: 'Payment failed', tone: 'danger' },
  paused: { label: 'Paused', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  completed: { label: 'Ended', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
  failed: { label: "Couldn't start", tone: 'danger' },
};

const INTERVAL_WORD: Record<string, [string, string]> = {
  week: ['week', 'weeks'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

// "₹2,000 a month" / "₹5,000 every 3 months". No shared formatter exists
// for billing cycles yet (see @udyamflow/tokens).
function priceLine(cents: number, currency: string, interval: string, count: number) {
  const [one, many] = INTERVAL_WORD[interval] ?? [interval, `${interval}s`];
  const money = formatMoney(cents, currency);
  return count <= 1 ? `${money} a ${one}` : `${money} every ${count} ${many}`;
}

export function MembershipsSettings({
  paymentsReady,
  webhookUrl,
  publicUrl,
}: {
  paymentsReady: boolean;
  webhookUrl: string;
  publicUrl: string | null;
}) {
  const { isAdmin, platformStaff } = useWorkspace();
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const plans = trpc.membership.listPlans.useQuery();

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/memberships"
        description="Sell plans like “₹2,000 a month”. Customers approve automatic payments once, with UPI Autopay, their bank account or a card, and are charged every cycle."
        memberNote="add plans or cancel memberships"
        actions={
          isAdmin && plans.data?.length ? (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              Add plan
            </Button>
          ) : undefined
        }
      />
      <div className="space-y-10">
        {!paymentsReady || publicUrl ? (
          <div className="space-y-4">
            {!paymentsReady ? (
              <Notice tone="warning" title="Automatic payments aren't switched on yet">
                You can set up plans now, but customers can't sign up until automatic payments in
                rupees are on for your workspace. Write to support and we'll turn them on.
                {platformStaff ? (
                  <span className="mt-1 block text-xs text-ink-soft">
                    Staff: the server has no Cashfree keys.
                  </span>
                ) : null}
              </Notice>
            ) : null}
            {publicUrl ? (
              <div className="max-w-xl space-y-1.5">
                <p className="text-sm font-medium text-ink">Sign-up page</p>
                <CopyField label="Sign-up page link" value={publicUrl} />
                <p className="text-xs text-ink-soft">
                  Share this link so customers can pick a plan and sign up.
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        <Section title="Plans">
          <Card>
            {plans.error ? (
              <CardBody>
                <QueryError
                  message={errorMessage(plans.error)}
                  retrying={plans.isFetching}
                  onRetry={() => void plans.refetch()}
                />
              </CardBody>
            ) : !plans.data ? (
              <SkeletonList rows={2} />
            ) : (
              <PlanList plans={plans.data} onEdit={setEditing} onAdd={() => setEditing('new')} />
            )}
          </Card>
        </Section>

        <Section title="Members" description="Customers on a plan, and when they're next charged.">
          <Card>
            <Subscribers />
          </Card>
        </Section>

        {platformStaff ? (
          <Card>
            <CardHeader
              title="Subscription webhook"
              description="Only UdyamFlow staff see this. Add it in Cashfree for subscription events."
            />
            <CardBody>
              <CopyField label="Subscription webhook" value={webhookUrl} />
            </CardBody>
          </Card>
        ) : null}
      </div>
      {editing ? (
        <PlanDialog plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </Page>
  );
}

function PlanList({
  plans,
  onEdit,
  onAdd,
}: {
  plans: Plan[];
  onEdit: (p: Plan) => void;
  onAdd: () => void;
}) {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const toggle = trpc.membership.updatePlan.useMutation({
    onSuccess: async (_r, vars) => {
      await utils.membership.listPlans.invalidate();
      toast.success(vars.active ? 'Plan activated' : 'Plan deactivated');
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't change the plan.")),
  });

  async function onToggle(p: Plan) {
    if (p.active) {
      const ok = await confirm({
        title: `Deactivate ${p.name}?`,
        body: 'It comes off your sign-up page, so nobody new can join. People already on it aren’t cancelled. You can activate it again later.',
        confirmLabel: 'Deactivate plan',
        cancelLabel: 'Keep plan',
        tone: 'danger',
      });
      if (!ok) return;
    }
    toggle.mutate({ id: p.id, active: !p.active });
  }

  const columns: Column<Plan>[] = [
    {
      key: 'name',
      header: 'Plan',
      width: '2fr',
      cell: (p) => (
        <span className="block min-w-0">
          <span className="block font-medium text-ink">{p.name}</span>
          {p.description ? (
            <span className="block text-sm font-normal text-ink-mute">{p.description}</span>
          ) : null}
          <span className="block text-sm font-normal text-ink-mute">
            {p.services.length > 0 ? (
              `Covers ${p.services.map((s) => s.name).join(', ')}`
            ) : (
              <span className="text-danger">Covers no services. Edit it to pick some.</span>
            )}
          </span>
          {p.sessionsPerCycle ? (
            <span className="block text-sm font-normal text-ink-mute">
              {p.sessionsPerCycle} {p.sessionsPerCycle === 1 ? 'visit' : 'visits'} each cycle
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      cell: (p) => (
        <span className="text-ink tabular-nums">
          {priceLine(p.amountCents, p.currency, p.interval, p.intervalCount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (p) =>
        p.active ? (
          <Badge tone="success" dot>
            Active
          </Badge>
        ) : (
          <Badge>Inactive</Badge>
        ),
    },
  ];

  return (
    <DataList
      rows={plans}
      columns={columns}
      rowKey={(p) => p.id}
      caption="Membership plans"
      actions={
        isAdmin
          ? (p) => (
              <span className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => onEdit(p)}
                >
                  Edit<span className="sr-only"> {p.name}</span>
                </Button>
                <Button
                  variant={p.active ? 'danger-ghost' : 'ghost'}
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  pending={toggle.isPending && toggle.variables?.id === p.id}
                  onClick={() => onToggle(p)}
                >
                  {p.active ? 'Deactivate' : 'Activate'}
                  <span className="sr-only"> {p.name}</span>
                </Button>
              </span>
            )
          : undefined
      }
      empty={
        <EmptyState
          icon={<Repeat />}
          title="No membership plans yet"
          body="A plan is a price each week, month or year that covers chosen services, like “₹2,000 a month for 8 visits”."
          action={
            isAdmin ? (
              <Button onClick={onAdd}>
                <Plus aria-hidden />
                Add your first plan
              </Button>
            ) : undefined
          }
        />
      }
    />
  );
}

function Subscribers() {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const subs = trpc.membership.listSubscriptions.useQuery();
  const locations = trpc.location.list.useQuery();
  const tz =
    locations.data?.find((l) => l.currency === 'INR')?.timezone ??
    locations.data?.[0]?.timezone ??
    'Asia/Kolkata';
  const cancel = trpc.membership.cancelSubscription.useMutation({
    onSuccess: async () => {
      await utils.membership.listSubscriptions.invalidate();
      toast.success('Membership cancelled');
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't cancel the membership.")),
  });

  async function onCancel(s: Subscription) {
    const ok = await confirm({
      title: `Cancel ${s.customerName}'s membership?`,
      body: `Automatic payments for ${s.planName} stop now and no more payments are taken.`,
      confirmLabel: 'Cancel membership',
      cancelLabel: 'Keep membership',
      tone: 'danger',
    });
    if (ok) cancel.mutate({ id: s.id });
  }

  if (subs.error) {
    return (
      <CardBody>
        <QueryError
          message={errorMessage(subs.error)}
          retrying={subs.isFetching}
          onRetry={() => void subs.refetch()}
        />
      </CardBody>
    );
  }
  if (!subs.data) return <SkeletonList rows={3} />;

  const columns: Column<Subscription>[] = [
    {
      key: 'customer',
      header: 'Customer',
      width: '1.3fr',
      cell: (s) => (
        <span className="block min-w-0">
          <Link
            href={`/customers/${s.customerId}`}
            className="font-medium text-ink underline-offset-4 hover:underline"
          >
            {s.customerName}
          </Link>
          {s.customerPhone ? (
            <span className="block text-sm font-normal text-ink-mute tabular-nums">
              {s.customerPhone}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'plan',
      header: 'Plan',
      width: '1.3fr',
      cell: (s) => (
        <span className="block min-w-0">
          <span className="block text-ink">{s.planName}</span>
          <span className="block text-sm tabular-nums">
            {priceLine(s.amountCents, s.currency, s.interval, s.intervalCount)}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (s) => {
        const st = STATUS[s.status] ?? { label: 'Unknown', tone: 'neutral' as const };
        return (
          <Badge tone={st.tone} dot>
            {st.label}
          </Badge>
        );
      },
    },
    {
      key: 'next',
      header: 'Next payment',
      mobileLabel: true,
      cell: (s) =>
        s.nextChargeAt && !TERMINAL.has(s.status) ? (
          <span className="tabular-nums">{formatDate(s.nextChargeAt, tz, { weekday: false })}</span>
        ) : (
          'None'
        ),
    },
  ];

  return (
    <DataList
      rows={subs.data}
      columns={columns}
      rowKey={(s) => s.id}
      caption="Members"
      actions={
        isAdmin
          ? (s) =>
              TERMINAL.has(s.status) ? null : (
                <Button
                  variant="danger-ghost"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  pending={cancel.isPending && cancel.variables?.id === s.id}
                  onClick={() => onCancel(s)}
                >
                  Cancel<span className="sr-only"> {s.customerName}'s membership</span>
                </Button>
              )
          : undefined
      }
      empty={
        <EmptyState
          icon={<Users />}
          title="No members yet"
          body="When customers sign up from your sign-up page, they show up here with their next payment date."
        />
      }
    />
  );
}

type PlanErrors = Partial<Record<'name' | 'price' | 'count' | 'sessions' | 'services', string>>;

function PlanDialog({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const formId = useId();
  const servicesLabelId = useId();
  const servicesErrorId = useId();
  const utils = trpc.useUtils();
  const toast = useToast();
  const services = trpc.service.list.useQuery();
  const serviceOptions = (services.data ?? []).map((s) => ({ id: s.id, name: s.name }));

  const initial = {
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    price: '',
    count: '1',
    interval: 'month' as Interval,
    sessions: '',
    serviceIds: plan?.services.map((s) => s.id) ?? [],
  };
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<PlanErrors>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const countRef = useRef<HTMLInputElement>(null);
  const sessionsRef = useRef<HTMLInputElement>(null);
  const servicesRef = useRef<HTMLFieldSetElement>(null);

  const dirty =
    f.name !== initial.name ||
    f.description !== initial.description ||
    f.price !== initial.price ||
    f.count !== initial.count ||
    f.interval !== initial.interval ||
    f.sessions !== initial.sessions ||
    f.serviceIds.join() !== initial.serviceIds.join();
  const canClose = useDialogGuard(dirty, onClose);

  const done = async (words: string) => {
    await utils.membership.listPlans.invalidate();
    toast.success(words);
    onClose();
  };
  const create = trpc.membership.createPlan.useMutation({ onSuccess: () => done('Plan added') });
  const update = trpc.membership.updatePlan.useMutation({ onSuccess: () => done('Plan saved') });
  const mutation = plan ? update : create;

  const set =
    (k: 'name' | 'description' | 'price' | 'count' | 'sessions') =>
    (e: { target: { value: string } }) => {
      const value = e.target.value;
      setF((p) => ({ ...p, [k]: value }));
      setErrors((p) => ({ ...p, [k]: undefined }));
    };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found: PlanErrors = {};
    if (f.name.trim().length < 2) found.name = 'Give it a name, like “Monthly unlimited”.';
    const price = Number(f.price.replace(/[,\s]/g, ''));
    const count = Number(f.count);
    const sessions = f.sessions.trim() ? Number(f.sessions) : null;
    if (!plan) {
      if (!f.price.trim() || !Number.isFinite(price) || price < 1 || price > 1_00_000)
        found.price = 'Enter a price between ₹1 and ₹1,00,000.';
      if (!Number.isInteger(count) || count < 1 || count > 12)
        found.count = 'Enter a number from 1 to 12.';
      if (sessions !== null && (!Number.isInteger(sessions) || sessions < 1 || sessions > 365))
        found.sessions = 'Enter a number from 1 to 365, or leave it empty.';
    }
    if (f.serviceIds.length === 0) found.services = 'Pick at least one service the plan covers.';
    setErrors(found);
    if (found.name) return nameRef.current?.focus();
    if (found.price) return priceRef.current?.focus();
    if (found.count) return countRef.current?.focus();
    if (found.sessions) return sessionsRef.current?.focus();
    if (found.services) return servicesRef.current?.querySelector('input')?.focus();

    if (plan) {
      update.mutate({
        id: plan.id,
        name: f.name.trim(),
        description: f.description.trim(),
        serviceIds: f.serviceIds,
      });
    } else {
      create.mutate({
        name: f.name.trim(),
        description: f.description.trim() || undefined,
        amountCents: Math.round(price * 100),
        currency: 'INR',
        interval: f.interval,
        intervalCount: count,
        sessionsPerCycle: sessions,
        serviceIds: f.serviceIds,
      });
    }
  }

  const price = Number(f.price.replace(/[,\s]/g, ''));

  return (
    <Dialog
      open
      onClose={onClose}
      canClose={canClose}
      size="md"
      title={plan ? `Edit ${plan.name}` : 'Add a plan'}
      footer={
        <>
          <Button variant="outline" onClick={() => canClose() && onClose()}>
            Cancel
          </Button>
          <Button type="submit" form={formId} pending={mutation.isPending}>
            {plan ? 'Save plan' : 'Add plan'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        <Field label="Name" error={errors.name} required>
          <Input
            ref={nameRef}
            placeholder="Monthly unlimited"
            value={f.name}
            onChange={set('name')}
          />
        </Field>

        {plan ? (
          <Notice
            title={priceLine(plan.amountCents, plan.currency, plan.interval, plan.intervalCount)}
          >
            The price and billing cycle can't change once a plan is saved, because customers
            approved automatic payments for that amount. To change the price, add a new plan and
            deactivate this one.
          </Notice>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Price in rupees" error={errors.price} required>
                <Input
                  ref={priceRef}
                  inputMode="decimal"
                  placeholder="2000"
                  value={f.price}
                  onChange={set('price')}
                />
              </Field>
              <Field
                label="Visits each cycle"
                optional
                error={errors.sessions}
                hint="Leave empty for unlimited."
              >
                <Input
                  ref={sessionsRef}
                  inputMode="numeric"
                  value={f.sessions}
                  onChange={set('sessions')}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Charge every" error={errors.count}>
                <Input ref={countRef} inputMode="numeric" value={f.count} onChange={set('count')} />
              </Field>
              <Field label="Cycle">
                <Select
                  value={f.interval}
                  onChange={(e) => setF((p) => ({ ...p, interval: e.target.value as Interval }))}
                >
                  <option value="week">{f.count === '1' ? 'Week' : 'Weeks'}</option>
                  <option value="month">{f.count === '1' ? 'Month' : 'Months'}</option>
                  <option value="year">{f.count === '1' ? 'Year' : 'Years'}</option>
                </Select>
              </Field>
            </div>
            <p className="text-sm text-ink-mute">
              The price and billing cycle can't change after you save, because customers approve
              automatic payments for that exact amount.
              {f.interval === 'year'
                ? ' UPI Autopay has no yearly option, so yearly plans are paid from a bank account or card.'
                : ''}
              {price > 15_000
                ? ' Above ₹15,000 a payment, customers paying by UPI Autopay or card confirm each payment again.'
                : ''}
            </p>
          </>
        )}

        <Field label="Description" optional hint="What's included, in a line or two.">
          <Textarea rows={3} value={f.description} onChange={set('description')} />
        </Field>

        <fieldset
          ref={servicesRef}
          aria-describedby={errors.services ? servicesErrorId : undefined}
          className="min-w-0 space-y-2"
        >
          <legend id={servicesLabelId} className="text-sm font-medium text-ink">
            Services it covers
          </legend>
          <p className="text-xs text-ink-soft">
            Members book these with a visit from their plan. You can change this later.
          </p>
          {services.error ? (
            <QueryError
              message={errorMessage(services.error)}
              retrying={services.isFetching}
              onRetry={() => void services.refetch()}
            />
          ) : !services.data ? (
            <div className="space-y-2" role="status" aria-label="Loading">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : serviceOptions.length === 0 ? (
            <Notice
              action={
                <Link
                  href="/settings/services"
                  className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4"
                >
                  Add a service
                </Link>
              }
            >
              Add a service first, then come back to make a plan.
            </Notice>
          ) : (
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-[var(--radius-control)] border border-border-strong p-2">
              {serviceOptions.map((svc) => (
                <Checkbox
                  key={svc.id}
                  className="min-h-11 items-center rounded-[var(--radius-control)] px-2 hover:bg-surface-mute"
                  checked={f.serviceIds.includes(svc.id)}
                  onCheckedChange={(on) => {
                    setF((p) => ({
                      ...p,
                      serviceIds: on
                        ? [...p.serviceIds, svc.id]
                        : p.serviceIds.filter((id) => id !== svc.id),
                    }));
                    setErrors((p) => ({ ...p, services: undefined }));
                  }}
                  label={svc.name}
                />
              ))}
            </div>
          )}
          {errors.services ? (
            <p id={servicesErrorId} className="text-xs font-medium text-danger">
              {errors.services}
            </p>
          ) : null}
        </fieldset>

        <FormError>{mutation.error ? errorMessage(mutation.error) : null}</FormError>
      </form>
    </Dialog>
  );
}
