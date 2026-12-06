'use client';

// Where booking invoices are made:
//   UdyamFlow GST invoices (built in, numbered per financial year),
//   Zoho Books or FreshBooks (accounting apps, connected over OAuth),
//   Stripe Invoicing (on the business's connected Stripe account).
// Plus the GST profile and exports for the accountant (CSV / Tally).

import { GST_STATES } from '@udyamflow/api/gst';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Checkbox,
  cn,
  Field,
  FormError,
  Input,
  Notice,
  Page,
  QueryError,
  Section,
  Select,
  Skeleton,
  Switch,
  Textarea,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { GstTurnoverPanel } from '@/components/invoicing/gst-turnover';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { usePageGuard } from '@/lib/use-unsaved-guard';

type OAuthProvider = 'freshbooks' | 'zoho_books';
type Provider = 'udyamflow' | 'zoho_books' | 'freshbooks' | 'stripe';

const PROVIDER_NAME: Record<Provider, string> = {
  udyamflow: 'UdyamFlow GST invoices',
  zoho_books: 'Zoho Books',
  freshbooks: 'FreshBooks',
  stripe: 'Stripe Invoicing',
};

const STATES = Object.entries(GST_STATES).sort((a, b) => a[1].localeCompare(b[1]));

export default function InvoicingSettingsPage() {
  return (
    <Page>
      <SettingsPageHeader
        href="/settings/invoicing"
        description="Make an invoice for every booking, from the bookings list or automatically once a customer pays. Use UdyamFlow’s GST invoices, Stripe, or send invoices straight to your accounting app."
        memberNote="change how invoices are made"
      />
      <div className="space-y-10">
        <Suspense fallback={null}>
          <ReturnNotice />
        </Suspense>
        <Providers />
        <GstTurnoverPanel />
        <GstProfileForm />
        <ExportPanel />
        <Section title="Coming soon" description="More accounting apps you'll be able to connect.">
          <ul className="grid gap-4 sm:grid-cols-2">
            <li>
              <Card className="h-full">
                <CardBody>
                  <p className="font-medium text-ink">QuickBooks Online</p>
                  <p className="mt-1 text-sm text-ink-mute">
                    Used by many small businesses in the US, UK, Canada and Australia.
                  </p>
                </CardBody>
              </Card>
            </li>
            <li>
              <Card className="h-full">
                <CardBody>
                  <p className="font-medium text-ink">Xero</p>
                  <p className="mt-1 text-sm text-ink-mute">
                    Popular with accountants in the UK, Australia and New Zealand.
                  </p>
                </CardBody>
              </Card>
            </li>
          </ul>
        </Section>
      </div>
    </Page>
  );
}

/** After coming back from Zoho Books or FreshBooks. */
function ReturnNotice() {
  const search = useSearchParams();
  const toast = useToast();
  const announced = useRef(false);
  const results = (
    [
      ['zoho', 'Zoho Books'],
      ['freshbooks', 'FreshBooks'],
    ] as const
  ).map(([key, label]) => ({ label, value: search.get(key) }));
  const connected = results.find((r) => r.value === 'connected');
  const failed = results.find((r) => r.value === 'error');

  useEffect(() => {
    if (connected && !announced.current) {
      announced.current = true;
      toast.success(`${connected.label} connected`);
    }
  }, [connected, toast]);

  if (!failed) return null;
  return (
    <Notice tone="danger" title={`${failed.label} didn't connect`}>
      Try connecting again. If it keeps failing, write to support and we'll look into it.
    </Notice>
  );
}

function Providers() {
  const { isAdmin, platformStaff } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const status = trpc.invoicing.status.useQuery();

  const choose = trpc.invoicing.updateSettings.useMutation({
    onSuccess: async (_r, vars) => {
      await utils.invoicing.status.invalidate();
      if (vars.provider && vars.provider !== 'none')
        toast.success(`Invoices now made with ${PROVIDER_NAME[vars.provider]}`);
    },
  });
  const auto = trpc.invoicing.updateSettings.useMutation({
    onSuccess: async (_r, vars) => {
      await utils.invoicing.status.invalidate();
      toast.success(
        vars.autoInvoice ? 'Automatic invoices turned on' : 'Automatic invoices turned off',
      );
    },
  });
  const turnOff = trpc.invoicing.updateSettings.useMutation({
    onSuccess: async () => {
      await utils.invoicing.status.invalidate();
      toast.success('Invoicing turned off');
    },
  });
  const connect = trpc.invoicing.connect.useMutation({
    onSuccess: (res) => window.location.assign(res.url),
  });
  const disconnect = trpc.invoicing.disconnect.useMutation({
    onSuccess: async (_r, vars) => {
      await utils.invoicing.status.invalidate();
      toast.success(`${PROVIDER_NAME[vars.provider]} disconnected`);
    },
  });

  if (status.error) {
    return (
      <QueryError
        message={errorMessage(status.error)}
        retrying={status.isFetching}
        onRetry={() => void status.refetch()}
      />
    );
  }
  const s = status.data;
  if (!s) {
    return (
      <div className="grid gap-4 sm:grid-cols-2" role="status" aria-label="Loading">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i}>
            <CardBody className="space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </CardBody>
          </Card>
        ))}
      </div>
    );
  }

  const provider = s.provider;
  const busy = choose.isPending || turnOff.isPending;

  async function onDisconnect(p: OAuthProvider) {
    const label = PROVIDER_NAME[p];
    const ok = await confirm({
      title: `Disconnect ${label}?`,
      body: `Invoices already in ${label} stay there. New invoices won't be sent to ${label} until you connect it again.`,
      confirmLabel: `Disconnect ${label}`,
      cancelLabel: `Keep ${label}`,
      tone: 'danger',
    });
    if (ok) disconnect.mutate({ provider: p });
  }

  async function onTurnOff() {
    const ok = await confirm({
      title: 'Turn off invoicing?',
      body: 'Bookings won’t get invoices until you choose where to make them again. Invoices already made are kept.',
      confirmLabel: 'Turn off invoicing',
      cancelLabel: 'Keep invoicing',
      tone: 'danger',
    });
    if (ok) turnOff.mutate({ provider: 'none', autoInvoice: false });
  }

  const notAvailable = (staffHint: string) => (
    <>
      <p className="mt-3">
        Not switched on for your workspace yet. Write to support if you'd like to use it.
      </p>
      {platformStaff ? <p className="mt-1 text-xs text-ink-soft">Staff: {staffHint}</p> : null}
    </>
  );

  function oauthExtras(p: OAuthProvider) {
    const info = p === 'freshbooks' ? s!.freshbooks : s!.zoho;
    if (!info.available) return notAvailable(`the server has no ${PROVIDER_NAME[p]} app keys.`);
    const label = PROVIDER_NAME[p];
    return (
      <div className="mt-3 space-y-2">
        {info.connected ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {info.businessName ? (
              <span className="text-ink">Connected to {info.businessName}</span>
            ) : null}
            {isAdmin ? (
              <Button
                variant="danger-ghost"
                size="sm"
                className="min-h-11 sm:min-h-9"
                pending={disconnect.isPending && disconnect.variables?.provider === p}
                onClick={() => onDisconnect(p)}
              >
                Disconnect<span className="sr-only"> {label}</span>
              </Button>
            ) : null}
          </div>
        ) : isAdmin ? (
          <Button
            variant="outline"
            pending={connect.isPending && connect.variables?.provider === p}
            onClick={() => connect.mutate({ provider: p })}
          >
            Connect {label}
          </Button>
        ) : null}
        <FormError>
          {connect.error && connect.variables?.provider === p
            ? errorMessage(connect.error)
            : disconnect.error && disconnect.variables?.provider === p
              ? errorMessage(disconnect.error)
              : null}
        </FormError>
      </div>
    );
  }

  const card = (
    p: Provider,
    props: { subtitle: string; badge: ReactNode; usable: boolean; children: ReactNode },
  ) => (
    <ProviderCard
      name={PROVIDER_NAME[p]}
      subtitle={props.subtitle}
      badge={props.badge}
      selected={provider === p}
      onSelect={isAdmin && props.usable ? () => choose.mutate({ provider: p }) : undefined}
      pending={choose.isPending && choose.variables?.provider === p}
      disabled={busy}
      error={choose.error && choose.variables?.provider === p ? errorMessage(choose.error) : null}
    >
      {props.children}
    </ProviderCard>
  );

  return (
    <>
      <Section title="Where invoices are made" description="Pick one. You can switch at any time.">
        <div className="grid gap-4 sm:grid-cols-2">
          {card('udyamflow', {
            subtitle: 'Built in and free. Best for businesses in India.',
            badge: (
              <Badge tone="success" dot>
                Ready
              </Badge>
            ),
            usable: true,
            children: (
              <p>
                Tax invoices (CGST and SGST, or IGST) or bills of supply, numbered per financial
                year, each with a page you can share and print. Fill in your GST profile below.
              </p>
            ),
          })}
          {card('zoho_books', {
            subtitle: 'Accounting app with GST built in.',
            badge: connectionBadge(s.zoho.available, s.zoho.connected),
            usable: s.zoho.connected,
            children: (
              <>
                <p>
                  Customers, GST invoices and payments go into your Zoho Books organisation, ready
                  for GSTR-1 filing from Zoho.
                </p>
                {oauthExtras('zoho_books')}
              </>
            ),
          })}
          {card('freshbooks', {
            subtitle: 'Accounting app for the US, Canada and UK.',
            badge: connectionBadge(s.freshbooks.available, s.freshbooks.connected),
            usable: s.freshbooks.connected,
            children: (
              <>
                <p>
                  Clients, invoices and payments go into FreshBooks. Paid bookings are recorded as
                  paid; FreshBooks emails unpaid ones.
                </p>
                {oauthExtras('freshbooks')}
              </>
            ),
          })}
          {card('stripe', {
            subtitle: 'Built in, for payments outside India.',
            badge: !s.stripe.available ? (
              <Badge>Not available</Badge>
            ) : s.stripe.ready ? (
              <Badge tone="success" dot>
                Ready
              </Badge>
            ) : (
              <Badge tone="warning">Connect Stripe first</Badge>
            ),
            usable: s.stripe.ready,
            children: (
              <>
                <p>
                  Branded invoices with an online pay page, from your connected Stripe account.
                  Stripe charges a small fee on each paid invoice.
                </p>
                {!s.stripe.available ? (
                  notAvailable('the server has no Stripe keys.')
                ) : !s.stripe.ready ? (
                  <Link
                    href="/settings/payments"
                    className={cn(buttonVariants({ variant: 'link' }), 'mt-3 min-h-11')}
                  >
                    Connect Stripe in Payments
                  </Link>
                ) : null}
              </>
            ),
          })}
        </div>
      </Section>

      <Card>
        <CardBody className="space-y-3">
          <Switch
            checked={s.autoInvoice}
            disabled={!isAdmin || provider === 'none' || auto.isPending || busy}
            onCheckedChange={(v) => auto.mutate({ autoInvoice: v })}
            label="Invoice bookings automatically when they're paid"
            description={
              provider === 'none'
                ? 'Choose where invoices are made first.'
                : 'The invoice is marked paid and emailed to the customer as a receipt.'
            }
          />
          <FormError>{auto.error ? errorMessage(auto.error) : null}</FormError>
        </CardBody>
        {isAdmin && provider !== 'none' ? (
          <CardFooter className="justify-start">
            <Button
              variant="danger-ghost"
              pending={turnOff.isPending}
              disabled={choose.isPending}
              onClick={onTurnOff}
            >
              Turn off invoicing
            </Button>
            <FormError className="basis-full">
              {turnOff.error ? errorMessage(turnOff.error) : null}
            </FormError>
          </CardFooter>
        ) : null}
      </Card>
    </>
  );
}

function connectionBadge(available: boolean, connected: boolean) {
  if (!available) return <Badge>Not available</Badge>;
  if (connected)
    return (
      <Badge tone="success" dot>
        Connected
      </Badge>
    );
  return <Badge>Not connected</Badge>;
}

type ProviderCardProps = {
  name: string;
  subtitle: string;
  badge: ReactNode;
  selected: boolean;
  onSelect?: () => void;
  pending: boolean;
  disabled: boolean;
  error: string | null;
  children: ReactNode;
};

function ProviderCard({
  name,
  subtitle,
  badge,
  selected,
  onSelect,
  pending,
  disabled,
  error,
  children,
}: ProviderCardProps) {
  return (
    <Card className={selected ? 'flex flex-col border-ink' : 'flex flex-col'}>
      <CardHeader title={name} description={subtitle} actions={badge} />
      <CardBody className="flex-1 text-sm text-ink-mute">{children}</CardBody>
      {selected || onSelect ? (
        <CardFooter className="justify-start">
          {selected ? (
            <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-success sm:min-h-10">
              <Check aria-hidden className="size-4" />
              Invoices are made here
            </span>
          ) : (
            <Button variant="outline" pending={pending} disabled={disabled} onClick={onSelect}>
              Use {name}
            </Button>
          )}
          <FormError className="basis-full">{error}</FormError>
        </CardFooter>
      ) : null}
    </Card>
  );
}

type Profile = {
  gstRegistered: boolean;
  gstin: string;
  legalName: string;
  stateCode: string;
  billingAddress: string;
  invoicePrefix: string;
};

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function GstProfileForm() {
  const profile = trpc.invoicing.gstProfile.useQuery();
  return (
    <Section
      id="gst-profile"
      title="GST profile"
      description="Printed on UdyamFlow invoices and used for Zoho Books. Not registered for GST? Leave it unticked and you'll issue bills of supply. Registration is needed above ₹20 lakh turnover for services in most states."
    >
      {profile.error ? (
        <QueryError
          message={errorMessage(profile.error)}
          retrying={profile.isFetching}
          onRetry={() => void profile.refetch()}
        />
      ) : !profile.data ? (
        <Card>
          <CardBody className="space-y-4" role="status" aria-label="Loading">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-20 w-full" />
          </CardBody>
        </Card>
      ) : (
        <GstProfileEditor
          initial={{
            gstRegistered: profile.data.gstRegistered,
            gstin: profile.data.gstin ?? '',
            legalName: profile.data.legalName ?? '',
            stateCode: profile.data.stateCode ?? '',
            billingAddress: profile.data.billingAddress ?? '',
            invoicePrefix: profile.data.invoicePrefix,
          }}
        />
      )}
    </Section>
  );
}

function GstProfileEditor({ initial }: { initial: Profile }) {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const [f, setF] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [errors, setErrors] = useState<{ legalName?: string; gstin?: string }>({});
  const legalRef = useRef<HTMLInputElement>(null);
  const gstinRef = useRef<HTMLInputElement>(null);
  const dirty = (Object.keys(f) as (keyof Profile)[]).some((k) => f[k] !== saved[k]);
  usePageGuard(dirty);

  const save = trpc.invoicing.updateGstProfile.useMutation({
    onSuccess: async () => {
      setSaved(f);
      await utils.invoicing.gstProfile.invalidate();
      await utils.invoicing.gstTurnover.invalidate();
      toast.success('GST profile saved');
    },
  });

  const set =
    (k: 'gstin' | 'legalName' | 'stateCode' | 'billingAddress' | 'invoicePrefix') =>
    (e: { target: { value: string } }) => {
      const value = e.target.value;
      setF((p) => ({ ...p, [k]: value }));
      if (k === 'gstin' || k === 'legalName') setErrors((p) => ({ ...p, [k]: undefined }));
    };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found: typeof errors = {};
    const legal = f.legalName.trim();
    if (legal && legal.length < 2) found.legalName = 'Enter at least 2 letters, or leave it empty.';
    if (f.gstRegistered && !GSTIN.test(f.gstin.trim().toUpperCase()))
      found.gstin = 'Enter your 15-character GSTIN, like 27AAPFU0939F1ZV.';
    setErrors(found);
    if (found.legalName) return legalRef.current?.focus();
    if (found.gstin) return gstinRef.current?.focus();
    save.mutate({
      gstRegistered: f.gstRegistered,
      gstin: f.gstRegistered && f.gstin.trim() ? f.gstin.trim() : null,
      legalName: legal || null,
      stateCode: f.stateCode || null,
      billingAddress: f.billingAddress.trim() || null,
      invoicePrefix: f.invoicePrefix,
    });
  }

  return (
    <Card>
      <form noValidate onSubmit={submit}>
        <fieldset disabled={!isAdmin} className="min-w-0">
          <legend className="sr-only">GST profile</legend>
          <CardBody className="space-y-4">
            <Checkbox
              checked={f.gstRegistered}
              onCheckedChange={(v) => {
                setF((p) => ({ ...p, gstRegistered: v }));
                setErrors((p) => ({ ...p, gstin: undefined }));
              }}
              label="We're registered for GST"
              description="Invoices then charge GST and show your GSTIN."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal or trade name" optional error={errors.legalName}>
                <Input
                  ref={legalRef}
                  autoComplete="organization"
                  value={f.legalName}
                  onChange={set('legalName')}
                />
              </Field>
              {f.gstRegistered ? (
                <Field
                  label="GSTIN"
                  required
                  error={errors.gstin}
                  hint="Your state is taken from it."
                >
                  <Input
                    ref={gstinRef}
                    autoCapitalize="characters"
                    placeholder="27AAPFU0939F1ZV"
                    value={f.gstin}
                    onChange={set('gstin')}
                  />
                </Field>
              ) : (
                <Field label="State">
                  <Select value={f.stateCode} onChange={set('stateCode')}>
                    <option value="">Outside India, or not needed</option>
                    {STATES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            <Field label="Billing address" optional>
              <Textarea
                rows={2}
                autoComplete="street-address"
                value={f.billingAddress}
                onChange={set('billingAddress')}
              />
            </Field>
            <Field
              label="Invoice number prefix"
              hint="Up to 4 letters, like INV. Invoice numbers start with it."
              className="max-w-xs"
            >
              <Input maxLength={4} value={f.invoicePrefix} onChange={set('invoicePrefix')} />
            </Field>
            <p className="text-sm text-ink-mute">
              Set each service's SAC code and GST rate in{' '}
              <Link href="/settings/services" className="text-ink underline underline-offset-4">
                Services
              </Link>
              . Prices include GST.
            </p>
            <FormError>{save.error ? errorMessage(save.error) : null}</FormError>
          </CardBody>
          {isAdmin ? (
            <CardFooter className="justify-start">
              <Button type="submit" pending={save.isPending}>
                Save GST profile
              </Button>
            </CardFooter>
          ) : null}
        </fieldset>
      </form>
    </Card>
  );
}

// Start of the current Indian financial year (1 April).
function fyStart(): string {
  const now = new Date();
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-04-01`;
}

const LEDGER_LABEL = {
  sales: 'Sales ledger',
  cgst: 'CGST ledger',
  sgst: 'SGST ledger',
  igst: 'IGST ledger',
  receipts: 'Payments received into',
} as const;

function ExportPanel() {
  const [from, setFrom] = useState(fyStart());
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [ledgers, setLedgers] = useState({
    sales: 'Sales - Services',
    cgst: 'Output CGST',
    sgst: 'Output SGST',
    igst: 'Output IGST',
    receipts: 'Payment Gateway',
  });
  const [showLedgers, setShowLedgers] = useState(false);
  const rangeError =
    !from || !to ? 'Pick both dates.' : from > to ? 'Pick an end date after the start date.' : null;

  const href = (format: 'csv' | 'tally') => {
    const q = new URLSearchParams({ format, from, to, ...(format === 'tally' ? ledgers : {}) });
    return `/api/export/invoices?${q.toString()}`;
  };

  return (
    <Section
      title="Export for your accountant"
      description="A CSV with GST columns for GSTR-1 or Excel, or a Tally XML file. In TallyPrime, import it from Gateway of Tally, then Import, then Transactions."
    >
      <Card>
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To" error={rangeError}>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            {rangeError ? (
              <>
                <Button variant="outline" disabled>
                  Download CSV
                </Button>
                <Button variant="outline" disabled>
                  Download Tally XML
                </Button>
              </>
            ) : (
              <>
                <a href={href('csv')} className={buttonVariants({ variant: 'outline' })}>
                  Download CSV
                </a>
                <a href={href('tally')} className={buttonVariants({ variant: 'outline' })}>
                  Download Tally XML
                </a>
              </>
            )}
          </div>
          <Button
            variant="link"
            className="min-h-11"
            aria-expanded={showLedgers}
            onClick={() => setShowLedgers((v) => !v)}
          >
            {showLedgers ? 'Hide Tally ledger names' : 'Change Tally ledger names'}
          </Button>
          {showLedgers ? (
            <div className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                {(Object.keys(ledgers) as (keyof typeof ledgers)[]).map((k) => (
                  <Field key={k} label={LEDGER_LABEL[k]}>
                    <Input
                      value={ledgers[k]}
                      onChange={(e) => setLedgers((p) => ({ ...p, [k]: e.target.value }))}
                    />
                  </Field>
                ))}
              </div>
              <p className="text-sm text-ink-mute">
                These ledgers must already exist in Tally. Customer ledgers are made under Sundry
                Debtors for you.
              </p>
            </div>
          ) : null}
        </CardBody>
      </Card>
    </Section>
  );
}
