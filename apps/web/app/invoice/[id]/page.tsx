import { formatInr, GST_STATES } from '@udyamflow/api/gst';
import { documentTitle, getPublicInvoice } from '@udyamflow/api/invoicing';
import { db, schema } from '@udyamflow/db';
import { formatDate, formatMoney, formatTime, formatZone } from '@udyamflow/tokens';
import { Badge } from '@udyamflow/ui';
import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BusinessContact } from '@/components/public/business-contact';
import { ForceLightScript } from '@/components/public/force-light-script';
import { PoweredBy } from '@/components/public/powered-by';
import { loadPublicTenantById } from '@/lib/public-tenant';
import { requestLocale } from '@/lib/request-locale';
import { publicThemeStyle } from '@/lib/theme';
import { PrintButton } from './print-button';

// Public, printable invoice for the built-in GST provider. The URL carries
// the invoice's random UUID, which is the only credential — same model as
// Stripe's hosted invoice links. Always light so it prints cleanly;
// "Download PDF" is the browser's print-to-PDF. Dates and times are in the
// booking location's timezone.

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Invoice',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

function stateLabel(code: string | null): string {
  if (!code) return '—';
  return `${GST_STATES[code] ?? 'Unknown'} (${code})`;
}

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getPublicInvoice(db, id);
  if (!data || data.invoice.status === 'pending') notFound();
  const { invoice: inv, booking, tenant, serviceName } = data;

  const [[loc], brand] = await Promise.all([
    db
      .select({ timezone: schema.location.timezone })
      .from(schema.booking)
      .innerJoin(schema.location, eq(schema.location.id, schema.booking.locationId))
      .where(eq(schema.booking.id, inv.bookingId)),
    loadPublicTenantById(inv.organizationId),
  ]);
  const timezone = loc?.timezone ?? 'Asia/Kolkata';
  const isInr = inv.currency === 'INR';
  // GST documents read in Indian formatting; other currencies follow the reader.
  const locale = isInr ? 'en-IN' : await requestLocale(inv.currency);

  const title = documentTitle(inv.documentType);
  const amt = (cents: number | null) =>
    isInr ? `₹${formatInr(cents ?? 0)}` : formatMoney(cents ?? 0, inv.currency, { locale });
  const issued = formatDate(inv.issuedAt ?? inv.createdAt, timezone, {
    locale,
    weekday: false,
    year: 'always',
  });
  const serviceDate = `${formatDate(booking.slotStart, timezone, { locale, weekday: false, year: 'always' })}, ${formatTime(booking.slotStart, timezone, { locale })} (${formatZone(timezone, booking.slotStart, { locale })})`;
  const taxInvoice = inv.documentType === 'tax_invoice';
  const interState = (inv.igstCents ?? 0) > 0;
  const rate = (inv.gstRateBps ?? 0) / 100;
  const label = 'text-xs text-ink-mute';

  return (
    <div
      className="min-h-dvh bg-bg px-4 py-6 text-ink sm:px-6 sm:py-10 print:bg-transparent print:p-0"
      style={brand ? publicThemeStyle(brand.theme) : undefined}
    >
      <ForceLightScript />
      <div className="mx-auto mb-4 flex max-w-[820px] justify-end print:hidden">
        <PrintButton />
      </div>
      <main
        id="main"
        className="mx-auto max-w-[820px] rounded-[var(--radius-container)] border border-border bg-surface p-5 text-sm break-words sm:p-10 print:rounded-none print:border-0 print:p-10"
      >
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between print:flex-row print:items-start print:justify-between">
          <div>
            {tenant.logoUrl && (
              <img src={tenant.logoUrl} alt="" className="mb-3 h-10 object-contain" />
            )}
            <p className="font-display text-lg font-semibold">{tenant.legalName || tenant.name}</p>
            {tenant.billingAddress && (
              <p className="mt-1 whitespace-pre-line text-ink-mute">{tenant.billingAddress}</p>
            )}
            {tenant.gstStateCode && (
              <p className="text-ink-mute">State: {stateLabel(tenant.gstStateCode)}</p>
            )}
            {inv.supplierGstin && <p className="mt-1 tabular-nums">GSTIN: {inv.supplierGstin}</p>}
          </div>
          <div className="sm:text-right print:text-right">
            <h1 className="text-xl font-semibold text-accent-ink">{title}</h1>
            <p className="mt-2 font-display tabular-nums">{inv.number}</p>
            <p className="text-ink-mute">Date: {issued}</p>
            <Badge tone={inv.status === 'paid' ? 'success' : 'warning'} className="mt-2">
              {inv.status === 'paid' ? 'Paid' : 'Payment due'}
            </Badge>
          </div>
        </header>

        <section className="grid grid-cols-1 gap-6 border-b border-border py-6 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h2 className={`${label} mb-1 font-sans font-normal`}>Billed to</h2>
            <p className="font-medium">{booking.customerName}</p>
            {booking.customerEmail && (
              <p className="break-all text-ink-mute">{booking.customerEmail}</p>
            )}
            {booking.customerPhone && <p className="text-ink-mute">{booking.customerPhone}</p>}
            {inv.customerGstin && <p className="mt-1 tabular-nums">GSTIN: {inv.customerGstin}</p>}
          </div>
          {inv.documentType !== 'invoice' && (
            <div className="sm:text-right print:text-right">
              <h2 className={`${label} mb-1 font-sans font-normal`}>Place of supply</h2>
              <p>{stateLabel(inv.placeOfSupply)}</p>
              {taxInvoice && <p className="mt-1 text-ink-mute">Reverse charge: No</p>}
            </div>
          )}
        </section>

        <div className="mt-6 overflow-x-auto print:overflow-visible">
          <table className="w-full">
            <thead>
              <tr className={`border-b border-border text-left ${label}`}>
                <th className="py-2 font-normal">Description</th>
                <th className="py-2 font-normal">SAC</th>
                <th className="py-2 text-right font-normal">
                  {taxInvoice ? 'Taxable value' : 'Amount'}
                </th>
                {taxInvoice && <th className="py-2 text-right font-normal">GST</th>}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border align-top">
                <td className="py-3">
                  <p className="font-medium">{serviceName}</p>
                  <p className="text-ink-mute">{serviceDate}</p>
                </td>
                <td className="py-3 tabular-nums">{inv.sacCode ?? '—'}</td>
                <td className="py-3 text-right tabular-nums">
                  {amt(inv.taxableCents ?? inv.amountCents)}
                </td>
                {taxInvoice && <td className="py-3 text-right tabular-nums">{rate}%</td>}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex justify-end">
          <dl className="w-full space-y-1.5 sm:w-[300px] print:w-[300px]">
            {taxInvoice && (
              <>
                <Row label="Taxable value" value={amt(inv.taxableCents)} />
                {interState ? (
                  <Row label={`IGST @ ${rate}%`} value={amt(inv.igstCents)} />
                ) : (
                  <>
                    <Row label={`CGST @ ${rate / 2}%`} value={amt(inv.cgstCents)} />
                    <Row label={`SGST @ ${rate / 2}%`} value={amt(inv.sgstCents)} />
                  </>
                )}
              </>
            )}
            <div className="flex justify-between border-t border-border-strong pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{amt(inv.amountCents)}</dd>
            </div>
          </dl>
        </div>

        <footer className="mt-10 space-y-1 border-t border-border pt-6 text-xs text-ink-mute">
          {inv.documentType === 'bill_of_supply' && (
            <p>
              {inv.taxNote ??
                (inv.supplierGstin
                  ? 'Exempt supply — no GST charged.'
                  : 'Supplier not registered under GST — no GST charged.')}
            </p>
          )}
          {taxInvoice && <p>Amounts are inclusive of GST.</p>}
          <p>This is a computer-generated document and does not require a signature.</p>
        </footer>
      </main>
      <div className="mx-auto mt-4 grid max-w-[820px] gap-1 print:hidden">
        <BusinessContact
          phone={brand?.theme.phone}
          email={brand?.theme.email}
          lead="Questions about this invoice?"
        />
        <PoweredBy />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-ink-mute">
      <dt>{label}</dt>
      <dd className="tabular-nums text-ink">{value}</dd>
    </div>
  );
}
