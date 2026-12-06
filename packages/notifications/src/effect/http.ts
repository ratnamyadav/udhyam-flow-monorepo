import { Cause, Context, Effect, Layer, Schedule } from 'effect';
import { ProviderUnavailable } from './errors';

// A small fetch-based HTTP service for provider calls:
//
// - every attempt has a timeout (default 8s) and the fetch is aborted when
//   it fires;
// - timeouts and network failures fail with ProviderUnavailable;
// - any HTTP answer, including 4xx/5xx, is returned as a response — each
//   provider reads its own error body (see `errorForStatus`);
// - idempotent requests only (GET/HEAD, or a request carrying an
//   idempotency key) are retried on timeout, network failure, 429 and 5xx,
//   with exponential backoff and jitter. A POST without a key is sent once:
//   a retry could create the object twice.
//
// `fetch` is resolved at call time (not when the layer is built), so tests
// that stub `globalThis.fetch` keep working.

export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type HttpRequest = {
  /** Provider name for errors, spans and logs (e.g. `cashfree`, `resend`). */
  readonly provider: string;
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
  /**
   * The idempotency key the caller put in the provider's header. Only used
   * to decide whether retrying is safe.
   */
  readonly idempotencyKey?: string;
  /** Per-attempt timeout. */
  readonly timeoutMs?: number;
  /** Extra attempts for idempotent requests (default 2). */
  readonly retries?: number;
};

export type HttpResponse = {
  readonly status: number;
  readonly ok: boolean;
  readonly headers: Headers;
  readonly text: string;
  /** Parsed JSON body, or null when the body is empty or not JSON. */
  readonly json: unknown;
};

export type HttpCallLog = {
  provider: string;
  method: HttpMethod;
  /** Origin + path, without the query string (it can carry message text). */
  target: string;
  status?: number;
  attempts: number;
  durationMs: number;
  outcome: 'ok' | 'http_error' | 'unavailable';
};

export type HttpService = {
  readonly request: (req: HttpRequest) => Effect.Effect<HttpResponse, ProviderUnavailable>;
};

export class Http extends Context.Service<Http, HttpService>()('udyamflow/Http') {}

export const DEFAULT_TIMEOUT_MS = 8_000;
export const DEFAULT_RETRIES = 2;
const RETRY_BASE_MS = 150;

export function isIdempotent(req: Pick<HttpRequest, 'method' | 'idempotencyKey'>): boolean {
  return req.method === 'GET' || req.method === 'HEAD' || !!req.idempotencyKey;
}

const retryableStatus = (status: number) => status === 429 || status >= 500;

function targetOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url.split('?')[0] ?? url;
  }
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Internal: a response worth retrying. Unwrapped back into a response once
// the retries are spent.
class RetryableResponse {
  readonly _tag = 'RetryableResponse';
  constructor(readonly response: HttpResponse) {}
}

export type MakeHttpOptions = {
  /** Fixed fetch implementation; defaults to `globalThis.fetch` at call time. */
  fetch?: typeof fetch;
  /** Called once per request (after retries) — wire it to a logger. */
  onCall?: (entry: HttpCallLog) => void;
  /** Base delay of the backoff (tests shorten it). */
  retryBaseMs?: number;
};

export function makeHttp(options: MakeHttpOptions = {}): HttpService {
  return {
    request: (req) => {
      const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const idempotent = isIdempotent(req);
      const retries = idempotent ? (req.retries ?? DEFAULT_RETRIES) : 0;
      const target = targetOf(req.url);
      let attempts = 0;
      const started = Date.now();

      const attempt = Effect.suspend(() => {
        attempts++;
        const doFetch = options.fetch ?? globalThis.fetch;
        return Effect.tryPromise({
          try: async (signal) => {
            const res = await doFetch(req.url, {
              method: req.method,
              headers: req.headers,
              body: req.body,
              signal,
            });
            const text = await res.text().catch(() => '');
            return {
              status: res.status,
              ok: res.ok,
              headers: res.headers,
              text,
              json: parseJson(text),
            } satisfies HttpResponse;
          },
          catch: (cause) =>
            new ProviderUnavailable({
              provider: req.provider,
              message: `${req.provider} ${req.method} ${target} failed: ${
                cause instanceof Error ? cause.message : 'network error'
              }`,
              cause,
            }),
        }).pipe(
          Effect.timeout(timeoutMs),
          Effect.catchIf(Cause.isTimeoutError, (cause) =>
            Effect.fail(
              new ProviderUnavailable({
                provider: req.provider,
                message: `${req.provider} ${req.method} ${target} timed out after ${timeoutMs}ms`,
                cause,
              }),
            ),
          ),
          Effect.flatMap((res) =>
            idempotent && retryableStatus(res.status)
              ? Effect.fail(new RetryableResponse(res))
              : Effect.succeed(res),
          ),
        );
      });

      const policy = Schedule.exponential(`${options.retryBaseMs ?? RETRY_BASE_MS} millis`).pipe(
        Schedule.jittered,
      );

      return attempt.pipe(
        Effect.retry({ schedule: policy, times: retries }),
        Effect.catchIf(
          (e): e is RetryableResponse => e instanceof RetryableResponse,
          (e) => Effect.succeed(e.response),
        ),
        Effect.tapError(() =>
          Effect.sync(() =>
            options.onCall?.({
              provider: req.provider,
              method: req.method,
              target,
              attempts,
              durationMs: Date.now() - started,
              outcome: 'unavailable',
            }),
          ),
        ),
        Effect.tap((res) =>
          Effect.sync(() =>
            options.onCall?.({
              provider: req.provider,
              method: req.method,
              target,
              status: res.status,
              attempts,
              durationMs: Date.now() - started,
              outcome: res.ok ? 'ok' : 'http_error',
            }),
          ),
        ),
        Effect.withSpan(`http.${req.provider}`, {
          attributes: { 'http.method': req.method, 'http.url': target },
        }),
      );
    },
  };
}

/** Live layer: global fetch, default timeouts and retries. */
export const HttpLive = (options: MakeHttpOptions = {}) => Layer.succeed(Http, makeHttp(options));
