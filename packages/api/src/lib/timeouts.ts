// Upper bounds for outbound calls. Serverless invocations are billed (and
// eventually killed) while they wait, and a hung provider would otherwise
// stall the request that triggered it.

/** Payment, invoicing and messaging providers. */
export const PROVIDER_TIMEOUT_MS = 8_000;
/** Upstash rate-limit store — on the hot path of every public endpoint. */
export const RATE_LIMIT_TIMEOUT_MS = 2_000;

// `AbortSignal.timeout` exists in every runtime we deploy to (Node 20+), but
// the Expo app type-checks this package with React Native's lib, which
// doesn't declare it.
type TimeoutCapable = { timeout(ms: number): AbortSignal };
export const timeoutSignal = (ms: number): AbortSignal =>
  (AbortSignal as unknown as TimeoutCapable).timeout(ms);

export const providerSignal = () => timeoutSignal(PROVIDER_TIMEOUT_MS);
