// A public booking must leave the business a way to reach the customer (and
// somewhere to send the confirmation): a phone number with at least 6 digits,
// or an email. The booking page validates the same rule before submitting.

export function hasCustomerContact(v: { customerEmail?: string; customerPhone?: string }): boolean {
  if (v.customerEmail?.trim()) return true;
  return (v.customerPhone?.replace(/\D/g, '').length ?? 0) >= 6;
}
