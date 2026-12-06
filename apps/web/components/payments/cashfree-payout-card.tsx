'use client';

import type { StatusTone } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Dialog,
  Field,
  FormError,
  Input,
  Notice,
  QueryError,
  Select,
  Skeleton,
  useToast,
} from '@udyamflow/ui';
import { useId, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';

// Cashfree Easy Split onboarding. Registers the business's bank account or
// UPI ID as a Cashfree vendor so payments in rupees settle to them directly.

const TITLE = 'Cashfree';
const SUBTITLE = 'Payments in rupees by UPI, card and net banking.';

const ACCOUNT_TYPES = [
  'Individual',
  'Proprietorship',
  'Partnership',
  'Private Limited',
  'Public Limited',
  'LLP',
  'Trust',
  'Society',
];

const BUSINESS_TYPE_BY_PROFESSION: Record<string, string> = {
  doctor: 'Healthcare',
  therapist: 'Healthcare',
  teacher: 'Education',
  fitness: 'Sports and Fitness',
  sports: 'Sports and Fitness',
  salon: 'Beauty and Wellness',
};

// Cashfree vendor statuses, in words.
function vendorStatus(status: string | null): { label: string; tone: StatusTone } {
  switch (status) {
    case 'ACTIVE':
      return { label: 'Payouts on', tone: 'success' };
    case 'BANK_VALIDATION_FAILED':
      return { label: 'Bank details not verified', tone: 'danger' };
    case 'BLOCKED':
    case 'INACTIVE':
    case 'DELETED':
      return { label: 'Payouts paused', tone: 'danger' };
    default:
      return { label: 'Being verified', tone: 'warning' };
  }
}

export function CashfreePayoutCard() {
  const { isAdmin, platformStaff } = useWorkspace();
  const status = trpc.payment.cashfreeStatus.useQuery({ refresh: true });
  const settings = trpc.tenant.getSettings.useQuery();
  const [open, setOpen] = useState(false);

  if (status.error) {
    return (
      <Card>
        <CardHeader title={TITLE} description={SUBTITLE} />
        <CardBody>
          <QueryError
            message={errorMessage(status.error)}
            retrying={status.isFetching}
            onRetry={() => void status.refetch()}
          />
        </CardBody>
      </Card>
    );
  }

  const s = status.data;
  if (!s) {
    return (
      <Card>
        <CardHeader title={TITLE} description={SUBTITLE} />
        <CardBody className="space-y-2" role="status" aria-label="Loading">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </CardBody>
      </Card>
    );
  }

  if (!s.configured) {
    return (
      <Card>
        <CardHeader title={TITLE} description={SUBTITLE} actions={<Badge>Not available</Badge>} />
        <CardBody>
          <Notice>
            Online payments in rupees aren't switched on for your workspace yet. Write to support
            and we'll turn them on.
          </Notice>
          {platformStaff ? (
            <p className="mt-2 text-xs text-ink-soft">Staff: the server has no Cashfree keys.</p>
          ) : null}
        </CardBody>
      </Card>
    );
  }

  if (s.vendorId) {
    const v = vendorStatus(s.status);
    const active = s.status === 'ACTIVE';
    return (
      <Card>
        <CardHeader
          title={TITLE}
          description={SUBTITLE}
          actions={
            <Badge tone={v.tone} dot>
              {v.label}
            </Badge>
          }
        />
        <CardBody className="space-y-2 text-sm text-ink-mute">
          {s.payoutLabel ? (
            <p>
              Payouts go to <span className="font-medium text-ink">{s.payoutLabel}</span>.
            </p>
          ) : null}
          {active ? (
            <p>Payments in rupees go straight to you.</p>
          ) : s.status === 'BANK_VALIDATION_FAILED' ? (
            <p>
              Cashfree couldn't verify these bank details. Write to support and we'll help you fix
              them. Until then, payments in rupees are collected in UdyamFlow’s account.
            </p>
          ) : (
            <p>
              Cashfree is checking your account. Until it's done, payments in rupees are collected
              in UdyamFlow’s account.
            </p>
          )}
          {platformStaff && s.remarks ? (
            <p className="text-xs text-ink-soft">Staff: Cashfree says “{s.remarks}”</p>
          ) : null}
        </CardBody>
        {!active ? (
          <CardFooter className="justify-start">
            <Button
              variant="outline"
              pending={status.isFetching}
              onClick={() => void status.refetch()}
            >
              Check status
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title={TITLE} description={SUBTITLE} actions={<Badge>Not set up</Badge>} />
      <CardBody>
        <p className="text-sm text-ink-mute">
          Add your bank account or UPI ID so payments in rupees go straight to you. Until then,
          they're collected in UdyamFlow’s account.
        </p>
      </CardBody>
      {isAdmin ? (
        <CardFooter className="justify-start">
          <Button onClick={() => setOpen(true)}>Set up payouts</Button>
        </CardFooter>
      ) : null}
      {open ? (
        <PayoutDialog
          defaultBusinessType={
            BUSINESS_TYPE_BY_PROFESSION[settings.data?.profession ?? ''] ?? 'Others'
          }
          onClose={() => setOpen(false)}
        />
      ) : null}
    </Card>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE = /^(?:\+?91|0)?[6-9]\d{9}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI = /^[\w.-]{2,256}@[a-zA-Z]{2,64}$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

type Values = {
  name: string;
  email: string;
  phone: string;
  accountHolder: string;
  accountNumber: string;
  ifsc: string;
  vpa: string;
  pan: string;
  gstin: string;
  accountType: string;
  businessType: string;
};
type Key = keyof Values;
const ORDER: Key[] = [
  'name',
  'email',
  'phone',
  'accountHolder',
  'accountNumber',
  'ifsc',
  'vpa',
  'pan',
  'gstin',
  'businessType',
];

function validate(f: Values, kind: 'bank' | 'upi'): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {};
  if (f.name.trim().length < 2) e.name = 'Enter the business or owner name.';
  if (!EMAIL.test(f.email.trim())) e.email = 'Enter an email address, like you@example.com.';
  if (!INDIAN_MOBILE.test(f.phone.replace(/[\s-]/g, '')))
    e.phone = 'Enter a 10-digit Indian mobile number.';
  if (f.accountHolder.trim().length < 2) e.accountHolder = 'Enter the name on the account.';
  if (kind === 'bank') {
    if (!/^\d{9,18}$/.test(f.accountNumber.replace(/\s/g, '')))
      e.accountNumber = 'Account numbers are 9 to 18 digits.';
    if (!IFSC.test(f.ifsc.trim().toUpperCase()))
      e.ifsc = 'Enter the 11-character IFSC, like HDFC0001234.';
  } else if (!UPI.test(f.vpa.trim())) {
    e.vpa = 'Enter a UPI ID, like name@okbank.';
  }
  if (!PAN.test(f.pan.trim().toUpperCase())) e.pan = 'Enter the 10-character PAN, like ABCDE1234F.';
  if (f.gstin.trim() && !GSTIN.test(f.gstin.trim().toUpperCase()))
    e.gstin = 'Enter the 15-character GSTIN, or leave it empty.';
  if (f.businessType.trim().length < 2) e.businessType = 'Say what kind of business this is.';
  return e;
}

function PayoutDialog({
  defaultBusinessType,
  onClose,
}: {
  defaultBusinessType: string;
  onClose: () => void;
}) {
  const formId = useId();
  const utils = trpc.useUtils();
  const toast = useToast();
  const connect = trpc.payment.connectCashfree.useMutation({
    onSuccess: async () => {
      await utils.payment.cashfreeStatus.invalidate();
      toast.success('Payout details sent to Cashfree');
      onClose();
    },
  });
  const [kind, setKind] = useState<'bank' | 'upi'>('bank');
  const [f, setF] = useState<Values>({
    name: '',
    email: '',
    phone: '',
    accountHolder: '',
    accountNumber: '',
    ifsc: '',
    vpa: '',
    pan: '',
    gstin: '',
    accountType: 'Individual',
    businessType: defaultBusinessType,
  });
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const refs = useRef<Partial<Record<Key, HTMLInputElement | null>>>({});
  const dirty = ORDER.some((k) => k !== 'businessType' && f[k].trim() !== '');
  const canClose = useDialogGuard(dirty, onClose);

  const bind = (k: Key) => ({
    ref: (el: HTMLInputElement | null) => {
      refs.current[k] = el;
    },
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setF((p) => ({ ...p, [k]: value }));
      setErrors((p) => ({ ...p, [k]: undefined }));
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(f, kind);
    setErrors(found);
    const first = ORDER.find((k) => found[k]);
    if (first) {
      refs.current[first]?.focus();
      return;
    }
    connect.mutate({
      name: f.name.trim(),
      email: f.email.trim(),
      phone: f.phone.trim(),
      payout:
        kind === 'bank'
          ? {
              kind,
              accountHolder: f.accountHolder.trim(),
              accountNumber: f.accountNumber.replace(/\s/g, ''),
              ifsc: f.ifsc.trim().toUpperCase(),
            }
          : { kind, accountHolder: f.accountHolder.trim(), vpa: f.vpa.trim() },
      pan: f.pan.trim().toUpperCase(),
      gstin: f.gstin.trim() ? f.gstin.trim().toUpperCase() : undefined,
      accountType: f.accountType,
      businessType: f.businessType.trim(),
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      canClose={canClose}
      size="lg"
      title="Set up payouts"
      description="Your details go straight to Cashfree to be verified. UdyamFlow doesn't keep your bank details."
      footer={
        <>
          <Button variant="outline" onClick={() => canClose() && onClose()}>
            Cancel
          </Button>
          <Button type="submit" form={formId} pending={connect.isPending}>
            Send to Cashfree
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        <Field label="Business or owner name" error={errors.name} required>
          <Input autoComplete="organization" {...bind('name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" error={errors.email} required>
            <Input type="email" autoComplete="email" inputMode="email" {...bind('email')} />
          </Field>
          <Field label="Mobile number" error={errors.phone} required>
            <Input type="tel" autoComplete="tel" inputMode="tel" {...bind('phone')} />
          </Field>
        </div>
        <Field label="Pay me into">
          <Select value={kind} onChange={(e) => setKind(e.target.value as 'bank' | 'upi')}>
            <option value="bank">Bank account</option>
            <option value="upi">UPI ID</option>
          </Select>
        </Field>
        <Field label="Account holder name" error={errors.accountHolder} required>
          <Input autoComplete="name" {...bind('accountHolder')} />
        </Field>
        {kind === 'bank' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Account number" error={errors.accountNumber} required>
              <Input inputMode="numeric" autoComplete="off" {...bind('accountNumber')} />
            </Field>
            <Field label="IFSC" error={errors.ifsc} required>
              <Input autoCapitalize="characters" autoComplete="off" {...bind('ifsc')} />
            </Field>
          </div>
        ) : (
          <Field label="UPI ID" error={errors.vpa} required>
            <Input placeholder="name@okbank" autoComplete="off" {...bind('vpa')} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="PAN" error={errors.pan} required>
            <Input autoCapitalize="characters" autoComplete="off" {...bind('pan')} />
          </Field>
          <Field label="GSTIN" optional error={errors.gstin}>
            <Input autoCapitalize="characters" autoComplete="off" {...bind('gstin')} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type of business entity">
            <Select
              value={f.accountType}
              onChange={(e) => setF((p) => ({ ...p, accountType: e.target.value }))}
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Business category"
            error={errors.businessType}
            hint="For example Healthcare or Education."
          >
            <Input {...bind('businessType')} />
          </Field>
        </div>
        <FormError>{connect.error ? errorMessage(connect.error) : null}</FormError>
      </form>
    </Dialog>
  );
}
