// Phone entry on public pages: a country code picked from a short list
// (defaulting to the business's country) plus the local number. Numbers the
// customer types with their own "+" prefix are kept as typed.

export type DialCode = { code: string; label: string };

export const DIAL_CODES: DialCode[] = [
  { code: '+91', label: 'India +91' },
  { code: '+1', label: 'US / Canada +1' },
  { code: '+44', label: 'UK +44' },
  { code: '+971', label: 'UAE +971' },
  { code: '+65', label: 'Singapore +65' },
  { code: '+61', label: 'Australia +61' },
  { code: '+49', label: 'Germany +49' },
  { code: '+33', label: 'France +33' },
  { code: '+81', label: 'Japan +81' },
  { code: '+27', label: 'South Africa +27' },
  { code: '+55', label: 'Brazil +55' },
];

const BY_ZONE: Record<string, string> = {
  'Asia/Kolkata': '+91',
  'Asia/Calcutta': '+91',
  'Asia/Dubai': '+971',
  'Asia/Singapore': '+65',
  'Asia/Tokyo': '+81',
  'Australia/Sydney': '+61',
  'Australia/Melbourne': '+61',
  'Europe/London': '+44',
  'Europe/Berlin': '+49',
  'Europe/Paris': '+33',
  'Africa/Johannesburg': '+27',
  'America/Sao_Paulo': '+55',
};

/** Default dial code for a business: INR → India; else by timezone; else none. */
export function defaultDialCode(currency: string | null | undefined, timezone: string): string {
  if (currency?.toUpperCase() === 'INR') return '+91';
  if (BY_ZONE[timezone]) return BY_ZONE[timezone]!;
  if (timezone.startsWith('America/')) return '+1';
  return '';
}

/** Digits only, for length checks. */
export function phoneDigits(value: string): number {
  return value.replace(/\D/g, '').length;
}

/** What to send: "+91 98765 43210". A number typed with "+" wins over the picker. */
export function composePhone(dialCode: string, local: string): string {
  const typed = local.trim();
  if (!typed) return '';
  if (typed.startsWith('+') || !dialCode) return typed;
  // Drop a trunk "0" ("098765…") before adding the country code.
  return `${dialCode} ${typed.replace(/^0+/, '')}`;
}

/** Splits a stored "+91 98765 43210" back into picker + local parts. */
export function splitPhone(value: string, fallbackCode: string): { code: string; local: string } {
  const v = value.trim();
  const match = DIAL_CODES.filter((d) => v.startsWith(`${d.code} `)).sort(
    (a, b) => b.code.length - a.code.length,
  )[0];
  if (match) return { code: match.code, local: v.slice(match.code.length + 1) };
  return { code: fallbackCode, local: v };
}
