'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { GST_STATES, isValidGstin } from '@udyamflow/api/gst';
import { formatDate, formatDuration, formatMoney, formatTime } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  type Column,
  DataList,
  EmptyState,
  Field,
  FormError,
  Input,
  Page,
  PageHeader,
  QueryError,
  Select,
  Skeleton,
  SkeletonList,
  StatusBadge,
  Textarea,
  useToast,
} from '@udyamflow/ui';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';
import { useActiveLocation } from '@/components/app-shell/location-context';
import { BookingDrawer } from '@/components/bookings/booking-detail';
import { durationMin, PAYMENT_TONE, paymentWords } from '@/lib/booking-status';
import { errorCode, errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { usePageGuard } from '@/lib/use-unsaved-guard';

type Customer = inferRouterOutputs<AppRouter>['customer']['get'];
type Visit = inferRouterOutputs<AppRouter>['customer']['listBookings'][number];

type Form = {
  name: string;
  email: string;
  phone: string;
  notes: string;
  gstin: string;
  stateCode: string;
};

const toForm = (c: Customer): Form => ({
  name: c.name,
  email: c.email ?? '',
  phone: c.phone ?? '',
  notes: c.notes ?? '',
  gstin: c.gstin ?? '',
  stateCode: c.stateCode ?? '',
});

const sameForm = (a: Form, b: Form) =>
  (Object.keys(a) as (keyof Form)[]).every((k) => a[k].trim() === b[k].trim());

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const customer = trpc.customer.get.useQuery(
    { id },
    { retry: (n, err) => errorCode(err) !== 'NOT_FOUND' && n < 2 },
  );
  const notFound = errorCode(customer.error) === 'NOT_FOUND';

  const back = (
    <Link
      href="/customers"
      className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:text-ink hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Customers
    </Link>
  );

  if (customer.error) {
    return (
      <Page>
        <PageHeader back={back} title={notFound ? 'Customer not found' : 'Customer'} />
        <QueryError
          title={notFound ? 'Customer not found' : "This customer didn't load"}
          message={
            notFound
              ? 'They may have been removed, or the link is wrong.'
              : errorMessage(customer.error)
          }
          onRetry={notFound ? undefined : () => void customer.refetch()}
          retrying={customer.isFetching}
        />
      </Page>
    );
  }

  if (!customer.data) {
    return (
      <Page>
        <PageHeader back={back} title={<Skeleton className="h-9 w-56" />} />
        <SkeletonList rows={5} />
      </Page>
    );
  }

  return <CustomerView customer={customer.data} back={back} />;
}

function CustomerView({ customer, back }: { customer: Customer; back: React.ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const contact = [customer.phone, customer.email].filter(Boolean).join(', ');
  return (
    <Page width="wide">
      <PageHeader
        back={back}
        title={customer.name}
        description={
          contact || `Customer since ${formatDate(customer.createdAt, 'UTC', { year: 'always' })}`
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Visits customerId={customer.id} onOpen={setOpenId} />
        <DetailsForm customer={customer} />
      </div>
      <BookingDrawer bookingId={openId} onClose={() => setOpenId(null)} />
    </Page>
  );
}

function Visits({ customerId, onOpen }: { customerId: string; onOpen: (id: string) => void }) {
  const { locations } = useActiveLocation();
  const visits = trpc.customer.listBookings.useQuery({ id: customerId });
  const multiLocation = locations.length > 1;

  const columns: Column<Visit>[] = [
    {
      key: 'when',
      header: 'When',
      width: '11rem',
      cell: (b) => (
        <span className="block">
          <span className="block font-medium text-ink">
            {formatDate(b.slotStart, b.timezone, { year: 'auto' })}
          </span>
          <span className="block text-sm tabular-nums text-ink-mute">
            {formatTime(b.slotStart, b.timezone)}
          </span>
        </span>
      ),
    },
    {
      key: 'what',
      header: 'Service',
      cell: (b) => (
        <span className="block min-w-0">
          <span className="block truncate text-ink">{b.serviceName ?? 'Appointment'}</span>
          <span className="block truncate text-sm text-ink-mute">
            {[formatDuration(durationMin(b)), b.resourceName, multiLocation ? b.locationName : null]
              .filter(Boolean)
              .join(', ')}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (b) => {
        const pay = paymentWords(b);
        return (
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={b.status} />
            {pay && b.status !== 'cancelled' && b.status !== 'expired' ? (
              <Badge tone={PAYMENT_TONE[b.paymentStatus] ?? 'neutral'}>{pay}</Badge>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'end',
      hideOnMobile: true,
      cell: (b) =>
        b.amountCents ? (
          <span className="tabular-nums">{formatMoney(b.amountCents, b.currency ?? 'INR')}</span>
        ) : (
          <span className="text-ink-mute">Free</span>
        ),
    },
  ];

  const count = visits.data?.length ?? 0;
  return (
    <section aria-labelledby="visits-heading" className="min-w-0">
      <h2 id="visits-heading" className="mb-3 font-display text-lg font-semibold text-ink">
        Visits{visits.data ? <span className="font-normal text-ink-mute"> ({count})</span> : null}
      </h2>
      {visits.error ? (
        <QueryError
          message={errorMessage(visits.error)}
          retrying={visits.isFetching}
          onRetry={() => void visits.refetch()}
        />
      ) : !visits.data ? (
        <SkeletonList rows={4} />
      ) : (
        <DataList
          rows={visits.data}
          columns={columns}
          rowKey={(b) => b.id}
          rowLabel={(b) =>
            `${b.serviceName ?? 'Booking'}, ${formatDate(b.slotStart, b.timezone)} at ${formatTime(b.slotStart, b.timezone)}`
          }
          onRowClick={(b) => onOpen(b.id)}
          caption="Visits"
          empty={
            <EmptyState
              icon={<CalendarDays />}
              title="No visits yet"
              body="Their bookings show here, newest first."
            />
          }
        />
      )}
    </section>
  );
}

function DetailsForm({ customer }: { customer: Customer }) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const { locations } = useActiveLocation();
  const showGst = locations.some((l) => l.currency === 'INR');

  const [saved, setSaved] = useState<Form>(() => toForm(customer));
  const [form, setForm] = useState<Form>(saved);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const refs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    gstin: useRef<HTMLInputElement>(null),
  };
  const dirty = !sameForm(form, saved);
  usePageGuard(dirty);

  // A fresh server copy replaces the form only when nothing is being edited.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only react to new server data
  useEffect(() => {
    const next = toForm(customer);
    setSaved(next);
    setForm((f) => (sameForm(f, saved) ? next : f));
  }, [customer]);

  const submitted = useRef<Form>(saved);
  const update = trpc.customer.update.useMutation({
    onSuccess: async () => {
      setSaved(submitted.current);
      await Promise.all([
        utils.customer.get.invalidate({ id: customer.id }),
        utils.customer.search.invalidate(),
        utils.customer.list.invalidate(),
      ]);
      toast.success('Customer saved');
    },
  });

  const set = (k: keyof Form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = 'Enter their name.';
    if (form.email.trim() && !EMAIL.test(form.email.trim()))
      next.email = 'Enter an email like name@example.com.';
    if (form.gstin.trim() && !isValidGstin(form.gstin.trim().toUpperCase()))
      next.gstin = 'This GSTIN doesn’t look right. It has 15 letters and digits.';
    setErrors(next);
    const firstBad = (['name', 'email', 'gstin'] as const).find((k) => next[k]);
    if (firstBad) {
      refs[firstBad].current?.focus();
      return;
    }
    submitted.current = form;
    update.mutate({
      id: customer.id,
      name: form.name.trim(),
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      notes: form.notes.trim() || null,
      ...(showGst ? { gstin: form.gstin.trim() || null, stateCode: form.stateCode || null } : {}),
    });
  }

  return (
    <Card className="h-fit">
      <CardHeader title="Details" description="Only your team sees these." />
      <CardBody>
        <form noValidate onSubmit={submit} className="space-y-4">
          <Field label="Name" error={errors.name} required>
            <Input
              ref={refs.name}
              autoComplete="off"
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
            />
          </Field>
          <Field label="Phone" optional>
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={form.phone}
              onChange={(e) => set('phone')(e.target.value)}
            />
          </Field>
          <Field label="Email" optional error={errors.email}>
            <Input
              ref={refs.email}
              type="email"
              autoComplete="off"
              value={form.email}
              onChange={(e) => set('email')(e.target.value)}
            />
          </Field>
          {showGst ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Field
                label="GSTIN"
                optional
                error={errors.gstin}
                hint="For a business customer. Their state is taken from it."
              >
                <Input
                  ref={refs.gstin}
                  autoComplete="off"
                  autoCapitalize="characters"
                  value={form.gstin}
                  onChange={(e) => set('gstin')(e.target.value)}
                />
              </Field>
              <Field label="State for GST" hint="Leave as is for most people.">
                <Select
                  value={form.stateCode}
                  disabled={!!form.gstin.trim()}
                  onChange={(e) => set('stateCode')(e.target.value)}
                >
                  <option value="">Same as your business</option>
                  {Object.entries(GST_STATES).map(([code, n]) => (
                    <option key={code} value={code}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
          <Field label="Notes" optional hint="Allergies, preferences, anything worth remembering.">
            <Textarea rows={4} value={form.notes} onChange={(e) => set('notes')(e.target.value)} />
          </Field>
          <FormError>{update.error ? errorMessage(update.error) : null}</FormError>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {dirty ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setForm(saved);
                  setErrors({});
                  update.reset();
                }}
              >
                Discard changes
              </Button>
            ) : (
              <span className="text-sm text-ink-mute">All changes saved</span>
            )}
            <Button type="submit" pending={update.isPending} disabled={!dirty}>
              Save
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
