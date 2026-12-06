import Stripe from 'stripe';
import { env } from './env';

// Lazily-constructed platform Stripe client. Null when STRIPE_SECRET_KEY is
// unset so callers can degrade to "not configured" instead of crashing.
//
// `apiVersion` is pinned to the version the installed SDK's types describe
// (billing/service.ts relies on `invoice.parent`, which only exists from
// basil onwards); bump it together with the `stripe` package. The SDK
// retries network errors and 409/429/5xx itself, reusing the request's
// idempotency key, so `maxNetworkRetries` is safe for creates too.

export const STRIPE_API_VERSION = '2026-05-27.dahlia' as const;
export const STRIPE_TIMEOUT_MS = 8_000;

let _stripe: Stripe | null = null;

export function getStripe(): Stripe | null {
  if (_stripe) return _stripe;
  const key = env.STRIPE_SECRET_KEY;
  if (!key) return null;
  _stripe = new Stripe(key, {
    apiVersion: STRIPE_API_VERSION,
    timeout: STRIPE_TIMEOUT_MS,
    maxNetworkRetries: 2,
  });
  return _stripe;
}
