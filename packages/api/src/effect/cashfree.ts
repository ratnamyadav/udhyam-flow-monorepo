import { Context, Effect, Layer } from 'effect';
import { env } from '../env';
import { errorForStatus, type ProviderCallError } from './errors';
import { Http, type HttpService } from './http';

// The one Cashfree HTTP transport, shared by the PG client (orders,
// refunds, Easy Split vendors — src/cashfree.ts) and the Subscriptions
// client (src/memberships/cashfree-subscriptions.ts). It owns the base URL,
// auth headers, API version, idempotency header, timeouts/retries (via
// Http) and the mapping of Cashfree's `{ message, code }` error bodies to
// typed provider errors.

export type CashfreeEnv = 'sandbox' | 'production';

export type CashfreeCredentials = {
  clientId: string;
  clientSecret: string;
  env: CashfreeEnv;
};

export type CashfreeCall = {
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  body?: unknown;
  idempotencyKey?: string;
  /** `x-api-version` — PG and Subscriptions pin different versions. */
  apiVersion: string;
  /** Explicit credentials (the Subscriptions client); defaults to the platform env. */
  credentials?: CashfreeCredentials;
  /** Send `Accept: application/json` (the Subscriptions SDK does). */
  acceptJson?: boolean;
};

export function cashfreeHost(env: CashfreeEnv): string {
  return env === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
}

/** Platform credentials from the environment, or null when unset. */
export function platformCashfreeCredentials(): CashfreeCredentials | null {
  const clientId = env.CASHFREE_CLIENT_ID;
  const clientSecret = env.CASHFREE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    env: env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox',
  };
}

export type CashfreeTransport = {
  readonly request: <T>(call: CashfreeCall) => Effect.Effect<T, ProviderCallError>;
};

export class Cashfree extends Context.Service<Cashfree, CashfreeTransport>()(
  'udyamflow/Cashfree',
) {}

export function makeCashfree(http: HttpService): CashfreeTransport {
  return {
    request: <T>(call: CashfreeCall) =>
      Effect.suspend(() => {
        // The PG client historically sent empty credentials when unset and
        // let Cashfree answer 401; keep that for the platform path so
        // behaviour (and error messages) don't change.
        const creds = call.credentials ?? {
          clientId: env.CASHFREE_CLIENT_ID ?? '',
          clientSecret: env.CASHFREE_CLIENT_SECRET ?? '',
          env: (env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox') as CashfreeEnv,
        };
        const headers: Record<string, string> = {
          'x-client-id': creds.clientId,
          'x-client-secret': creds.clientSecret,
          'x-api-version': call.apiVersion,
          ...(call.acceptJson ? { Accept: 'application/json' } : {}),
          ...(call.idempotencyKey ? { 'x-idempotency-key': call.idempotencyKey } : {}),
          ...(call.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        };
        return http
          .request({
            provider: 'cashfree',
            method: call.method,
            url: `${cashfreeHost(creds.env)}${call.path}`,
            headers,
            body: call.body !== undefined ? JSON.stringify(call.body) : undefined,
            idempotencyKey: call.idempotencyKey,
          })
          .pipe(
            Effect.flatMap((res) => {
              if (res.ok) {
                // Non-JSON success bodies come back as text (never seen in
                // practice; kept from the original client).
                const value = res.json ?? (res.text ? res.text : {});
                return Effect.succeed(value as T);
              }
              const parsed =
                res.json && typeof res.json === 'object'
                  ? (res.json as { message?: unknown; code?: unknown })
                  : null;
              const message =
                parsed?.message !== undefined
                  ? String(parsed.message)
                  : res.text.slice(0, 300) || `HTTP ${res.status}`;
              return Effect.fail(
                errorForStatus({
                  provider: 'cashfree',
                  status: res.status,
                  code: typeof parsed?.code === 'string' ? parsed.code : null,
                  body: res.text,
                  message: `Cashfree ${call.method} ${call.path} failed (${res.status}): ${message}`,
                }),
              );
            }),
          );
      }),
  };
}

export const CashfreeLive = Layer.effect(
  Cashfree,
  Effect.gen(function* () {
    return makeCashfree(yield* Http);
  }),
);
