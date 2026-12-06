// Upper bounds for outbound calls. Serverless invocations are billed (and
// eventually killed) while they wait, and a hung provider would otherwise
// stall the request that triggered it.

/** Payment, invoicing and messaging providers. */
export const PROVIDER_TIMEOUT_MS = 8_000;
/** Upstash rate-limit store — on the hot path of every public endpoint. */
export const RATE_LIMIT_TIMEOUT_MS = 2_000;

export const providerSignal = () => AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
