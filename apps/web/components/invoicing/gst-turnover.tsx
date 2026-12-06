'use client';

import { APPROACHING_RATIO, formatLakh } from '@udyamflow/api/gst';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardBody,
  CardHeader,
  Field,
  FormError,
  Input,
  Notice,
  QueryError,
  Skeleton,
  useToast,
} from '@udyamflow/ui';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

// GST registration limit: this financial year's turnover through UdyamFlow
// against the ₹20 lakh (₹10 lakh in some north-eastern states) threshold.
// Unregistered businesses are told when they're close and when they must
// register; registered ones just see their turnover.

const SOURCE_LABEL = {
  store: 'the limit you set',
  state: 'the lower limit for your state',
  platform: 'UdyamFlow’s default',
  statutory: 'the standard limit for services',
} as const;

// Server bounds, in rupees.
const MIN_LIMIT = 1_00_000;
const MAX_LIMIT = 2_00_00_000;

export function GstTurnoverPanel() {
  const { isAdmin } = useWorkspace();
  const t = trpc.invoicing.gstTurnover.useQuery();
  const [editing, setEditing] = useState(false);

  if (t.error) {
    return (
      <QueryError
        title="Your GST turnover didn't load"
        message={errorMessage(t.error)}
        retrying={t.isFetching}
        onRetry={() => void t.refetch()}
      />
    );
  }
  if (!t.data) {
    return (
      <Card>
        <CardBody className="space-y-3" role="status" aria-label="Loading">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="h-4 w-2/3" />
        </CardBody>
      </Card>
    );
  }

  const d = t.data;
  if (!d.applicable) return null;
  const pct = Math.min(100, Math.round((d.turnoverCents / d.limitCents) * 100));
  const bar = d.registered
    ? 'bg-ink'
    : d.level === 'exceeded'
      ? 'bg-danger'
      : d.level === 'approaching'
        ? 'bg-warning'
        : 'bg-ink';

  return (
    <Card>
      <CardHeader
        title="GST registration limit"
        description={`Financial year ${d.financialYear}`}
        actions={
          d.registered ? (
            <Badge tone="success" dot>
              GST registered
            </Badge>
          ) : (
            <Badge>Not registered</Badge>
          )
        }
      />
      <CardBody className="space-y-4">
        <div className="space-y-2">
          <p className="text-sm text-ink-mute">
            Turnover through UdyamFlow:{' '}
            <span className="font-medium text-ink tabular-nums">{formatLakh(d.turnoverCents)}</span>{' '}
            of <span className="tabular-nums">{formatLakh(d.limitCents)}</span>, which is{' '}
            {SOURCE_LABEL[d.limitSource]}.
          </p>
          <div
            role="progressbar"
            aria-label="Turnover against the GST registration limit"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2 overflow-hidden rounded-full bg-surface-mute"
          >
            <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
          </div>
        </div>

        {d.registered ? (
          <p className="text-sm text-ink-mute">
            You're registered for GST, so every invoice charges GST.
          </p>
        ) : d.level === 'exceeded' ? (
          <Notice tone="danger" title={`Your turnover has crossed ${formatLakh(d.limitCents)}`}>
            You need to apply for GST registration within 30 days. Once you have a GSTIN, tick
            “We're registered for GST” in your GST profile below and invoices will charge GST.
          </Notice>
        ) : d.level === 'approaching' ? (
          <Notice tone="warning" title={`You're at ${pct}% of the limit`}>
            Plan your GST registration now. You must register within 30 days of crossing{' '}
            {formatLakh(d.limitCents)}.
          </Notice>
        ) : (
          <p className="text-sm text-ink-mute">
            You're below the limit, so you can issue bills of supply without GST. We'll let you know
            at {Math.round(APPROACHING_RATIO * 100)}%.
          </p>
        )}
        <p className="text-xs text-ink-soft">
          This counts paid bookings and membership payments in rupees through UdyamFlow only. Add
          any other sales under the same PAN when you judge the limit.
        </p>

        {isAdmin ? (
          editing ? (
            <LimitForm
              storeLimitCents={d.storeLimitCents}
              limitCents={d.limitCents}
              onDone={() => setEditing(false)}
            />
          ) : (
            <Button variant="outline" onClick={() => setEditing(true)}>
              Change limit
            </Button>
          )
        ) : null}
      </CardBody>
    </Card>
  );
}

function LimitForm({
  storeLimitCents,
  limitCents,
  onDone,
}: {
  storeLimitCents: number | null;
  limitCents: number;
  onDone: () => void;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const [value, setValue] = useState(String((storeLimitCents ?? limitCents) / 100));
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const save = trpc.invoicing.setGstTurnoverLimit.useMutation({
    onSuccess: async () => {
      await utils.invoicing.gstTurnover.invalidate();
      toast.success('Limit saved');
      onDone();
    },
  });
  const reset = trpc.invoicing.setGstTurnoverLimit.useMutation({
    onSuccess: async () => {
      await utils.invoicing.gstTurnover.invalidate();
      toast.success('Standard limit restored');
      onDone();
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const rupees = Number(value.replace(/[,\s]/g, ''));
    if (!Number.isFinite(rupees) || rupees < MIN_LIMIT || rupees > MAX_LIMIT) {
      setError('Enter an amount between ₹1,00,000 and ₹2,00,00,000.');
      inputRef.current?.focus();
      return;
    }
    save.mutate({ limitCents: Math.round(rupees * 100) });
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-3">
      <Field
        label="Registration limit in rupees"
        error={error}
        hint="Only change this if your accountant says a different limit applies to you."
        className="max-w-xs"
      >
        <Input
          ref={inputRef}
          inputMode="numeric"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
      </Field>
      <FormError>{save.error ? errorMessage(save.error) : null}</FormError>
      <FormError>{reset.error ? errorMessage(reset.error) : null}</FormError>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" pending={save.isPending} disabled={reset.isPending}>
          Save limit
        </Button>
        {storeLimitCents !== null ? (
          <Button
            type="button"
            variant="outline"
            pending={reset.isPending}
            disabled={save.isPending}
            onClick={() => reset.mutate({ limitCents: null })}
          >
            Use the standard limit
          </Button>
        ) : null}
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// Compact nudge for the dashboard: only when an unregistered business is
// close to or over the limit.
export function GstTurnoverBanner() {
  const t = trpc.invoicing.gstTurnover.useQuery();
  const d = t.data;
  if (!d?.applicable || d.registered || d.level === 'ok') return null;
  return (
    <Notice
      tone={d.level === 'exceeded' ? 'danger' : 'warning'}
      className="mb-6"
      action={
        <Link href="/settings/invoicing" className={buttonVariants({ variant: 'outline' })}>
          Review GST
        </Link>
      }
    >
      <span className="text-ink">
        {d.level === 'exceeded'
          ? `Turnover this year has crossed ${formatLakh(d.limitCents)}. GST registration is due within 30 days.`
          : `You've reached ${formatLakh(d.turnoverCents)} of the ${formatLakh(d.limitCents)} GST registration limit.`}
      </span>
    </Notice>
  );
}
