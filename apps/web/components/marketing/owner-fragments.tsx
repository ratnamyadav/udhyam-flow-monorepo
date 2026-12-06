import { formatMoney, formatZone } from '@udyamflow/tokens';
import { CopyField } from '@udyamflow/ui';
import { accentScope } from './accent-scope';
import { accentFor, DEMO_BUSINESSES } from './demo-data';

// Small, real-looking pieces of the product for the "how it works" sections.
// They are static markup (no dead buttons) and use an example business.

const clinic = DEMO_BUSINESSES[0]!;
const salon = DEMO_BUSINESSES[1]!;
const frame = 'rounded-[var(--radius-container)] border border-border bg-surface p-4 sm:p-5';

export function ShareLinkFragment({ host }: { host: string }) {
  const base = `${host}/book/${clinic.slug}`;
  const places = [
    { where: 'WhatsApp Business profile', source: 'whatsapp' },
    { where: 'Instagram bio', source: 'instagram' },
    { where: 'Google Business Profile', source: 'google' },
  ];
  return (
    <div className={frame}>
      <p className="mb-2 text-sm font-medium text-ink">Your booking link</p>
      <CopyField value={base} label="Example booking link" />
      <ul className="mt-4 divide-y divide-border border-t border-border text-sm">
        {places.map((p) => (
          <li
            key={p.source}
            className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5"
          >
            <span className="text-ink">{p.where}</span>
            <span className="text-ink-soft">?source={p.source}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PayFragment() {
  const service = clinic.services[1]!;
  return (
    <div style={accentScope(accentFor(clinic))} className={`${frame} max-w-sm`}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-accent font-display text-sm font-semibold text-accent-fg"
        >
          {clinic.initials}
        </span>
        <p className="font-display text-base font-semibold text-ink">{clinic.name}</p>
      </div>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-ink-soft">Service</dt>
        <dd className="text-ink">{service.name}</dd>
        <dt className="text-ink-soft">With</dt>
        <dd className="text-ink">{clinic.columns[0]!.name}</dd>
        <dt className="text-ink-soft">When</dt>
        <dd className="text-ink">Tomorrow, 11:00 am</dd>
      </dl>
      <div className="mt-4 flex gap-2 text-sm">
        <span className="rounded-[var(--radius-control)] border border-accent bg-accent-soft px-3 py-1.5 font-medium text-accent-ink">
          UPI
        </span>
        <span className="rounded-[var(--radius-control)] border border-border-strong px-3 py-1.5 text-ink">
          Card
        </span>
      </div>
      <div className="mt-4 flex h-11 items-center justify-center rounded-[var(--radius-control)] bg-accent text-sm font-semibold text-accent-fg">
        Continue to pay {formatMoney(service.pricePaise, 'INR')}
      </div>
    </div>
  );
}

export function ReminderFragment() {
  return (
    <div className={`${frame} max-w-sm bg-bg`}>
      <div className="rounded-[var(--radius-container)] rounded-tl-sm border border-border bg-surface p-3.5">
        <p className="text-xs font-semibold text-ink-mute">{clinic.name}</p>
        <p className="mt-1 text-sm text-ink">
          Reminder: your follow-up session with {clinic.columns[0]!.name} is tomorrow at 11:00 am.
          Reply below if your plans have changed.
        </p>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-sm font-medium text-ink">
        {['Confirm', 'Cancel', 'Reschedule'].map((r) => (
          <span
            key={r}
            className="grid h-10 place-items-center rounded-[var(--radius-control)] border border-border bg-surface"
          >
            {r}
          </span>
        ))}
      </div>
    </div>
  );
}

export function InvoiceFragment() {
  const line = salon.services[0]!;
  const tax = Math.round(line.pricePaise * 0.09);
  const rows: Array<[string, number]> = [
    [line.name, line.pricePaise],
    ['CGST 9%', tax],
    ['SGST 9%', tax],
  ];
  return (
    <div className={`${frame} max-w-sm`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-base font-semibold text-ink">Tax invoice</p>
        <p className="text-sm text-ink-soft tabular-nums">No. 0042</p>
      </div>
      <p className="text-sm text-ink-mute">
        {salon.name}, {salon.city}
      </p>
      <table className="mt-4 w-full text-sm">
        <tbody>
          {rows.map(([label, paise]) => (
            <tr key={label} className="border-t border-border">
              <td className="py-2 text-ink">{label}</td>
              <td className="py-2 text-right font-display tabular-nums text-ink">
                {formatMoney(paise, 'INR', { locale: 'en-IN' })}
              </td>
            </tr>
          ))}
          <tr className="border-t border-border-strong">
            <td className="py-2 font-semibold text-ink">Total</td>
            <td className="py-2 text-right font-display text-base font-semibold tabular-nums text-ink">
              {formatMoney(line.pricePaise + tax * 2, 'INR', { locale: 'en-IN' })}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function LocationsFragment() {
  const rows = [
    { name: 'Baner, Pune', zone: 'Asia/Kolkata', currency: '₹ rupees', active: true },
    { name: 'Kothrud, Pune', zone: 'Asia/Kolkata', currency: '₹ rupees', active: false },
    { name: 'Dubai Marina', zone: 'Asia/Dubai', currency: '$ dollars', active: false },
  ];
  return (
    <div className={`${frame} max-w-sm p-2 sm:p-2`}>
      <p className="px-3 pb-1 pt-2 text-sm font-medium text-ink">Locations</p>
      <ul className="text-sm">
        {rows.map((r) => (
          <li
            key={r.name}
            className={`flex items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 py-2.5 ${r.active ? 'bg-surface-mute' : ''}`}
          >
            <span>
              <span className="block font-medium text-ink">{r.name}</span>
              <span className="block text-xs text-ink-soft">
                {formatZone(r.zone, new Date(), { locale: 'en-GB' })}, {r.currency}
              </span>
            </span>
            {r.active ? (
              <span className="rounded-full bg-brand px-2 text-xs font-semibold text-on-brand">
                Viewing
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
