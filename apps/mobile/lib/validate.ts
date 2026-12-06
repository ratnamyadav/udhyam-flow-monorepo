// One set of contact rules for every form (public booking, staff booking,
// sign-in). The server is the authority; these only catch typos early.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}

/** Enough digits to be a phone number someone can call or WhatsApp. */
export function isPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export type ContactErrors = { name?: string; phone?: string; email?: string };

/**
 * Name plus at least one way to reach the customer (the server requires a
 * phone number or an email). `requireContact` is false for staff walk-ins.
 */
export function validateContact(
  input: { name: string; phone: string; email: string },
  { requireContact = true }: { requireContact?: boolean } = {},
): ContactErrors {
  const errors: ContactErrors = {};
  const name = input.name.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  if (name.length < 2) errors.name = 'Enter a name.';
  if (phone && !isPhone(phone)) errors.phone = 'Check the phone number.';
  if (email && !isEmail(email)) errors.email = 'Check the email address.';
  if (requireContact && !phone && !email) {
    errors.phone = 'Add a phone number or an email so the business can reach you.';
  }
  return errors;
}
