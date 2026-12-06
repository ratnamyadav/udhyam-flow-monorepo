import { Data } from 'effect';

// Typed failures for calls to third-party providers (payment gateways,
// invoicing, messaging). They live here, the lowest package that talks to a
// provider, so @udyamflow/notifications and @udyamflow/api share one set;
// @udyamflow/api re-exports them from src/effect/errors.ts.
//
//   ProviderRejected     the provider answered and definitively refused
//                        (4xx other than 409/429). Nothing was created.
//   ProviderConflict     409: the object (or idempotency key) already
//                        exists. Callers usually adopt the existing one.
//   ProviderUnavailable  timeout, network failure, 429 or 5xx. Ambiguous:
//                        the request may have gone through, so a retry must
//                        reuse the same idempotency key.
//   ProviderNotConfigured  credentials for the provider are missing.

export class ProviderRejected extends Data.TaggedError('ProviderRejected')<{
  readonly provider: string;
  readonly status: number;
  readonly message: string;
  readonly code?: string | null;
  readonly body?: string;
  readonly cause?: unknown;
}> {}

export class ProviderConflict extends Data.TaggedError('ProviderConflict')<{
  readonly provider: string;
  readonly status: number;
  readonly message: string;
  readonly code?: string | null;
  readonly body?: string;
  readonly cause?: unknown;
}> {}

export class ProviderUnavailable extends Data.TaggedError('ProviderUnavailable')<{
  readonly provider: string;
  readonly message: string;
  /** HTTP status when the provider answered (429 / 5xx); absent for timeouts and network errors. */
  readonly status?: number;
  readonly code?: string | null;
  readonly body?: string;
  readonly cause?: unknown;
}> {}

export class ProviderNotConfigured extends Data.TaggedError('ProviderNotConfigured')<{
  readonly provider: string;
  readonly message: string;
}> {}

/** Any failure a provider call can produce once credentials are present. */
export type ProviderCallError = ProviderRejected | ProviderConflict | ProviderUnavailable;
export type ProviderError = ProviderCallError | ProviderNotConfigured;

/** Picks the error for a non-2xx HTTP answer. */
export function errorForStatus(args: {
  provider: string;
  status: number;
  message: string;
  code?: string | null;
  body?: string;
}): ProviderCallError {
  if (args.status === 409) return new ProviderConflict(args);
  if (args.status === 429 || args.status >= 500) return new ProviderUnavailable(args);
  return new ProviderRejected(args);
}

export const isProviderError = (u: unknown): u is ProviderError =>
  u instanceof ProviderRejected ||
  u instanceof ProviderConflict ||
  u instanceof ProviderUnavailable ||
  u instanceof ProviderNotConfigured;
