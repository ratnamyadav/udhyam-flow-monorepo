// Turns a thrown error (usually a tRPC client error) into copy a person can
// act on. Server messages written for people (BAD_REQUEST, CONFLICT,
// PRECONDITION_FAILED, NOT_FOUND) pass through; transport and internal
// failures get a plain sentence instead of an SDK string.

type MaybeTrpc = {
  message?: string;
  data?: { code?: string } | null;
  shape?: { data?: { code?: string } };
};

const GENERIC: Record<string, string> = {
  INTERNAL_SERVER_ERROR: 'Something went wrong on our side. Try again in a moment.',
  BAD_GATEWAY: "A payment or messaging provider didn't respond. Try again in a moment.",
  TIMEOUT: 'That took too long. Check your connection and try again.',
  TOO_MANY_REQUESTS: 'Too many attempts. Wait a minute, then try again.',
  UNAUTHORIZED: 'Your session ended. Sign in again to continue.',
  FORBIDDEN: 'Only owners and admins can do this.',
};

export function errorCode(err: unknown): string | undefined {
  const e = err as MaybeTrpc | null;
  return e?.data?.code ?? e?.shape?.data?.code;
}

export function errorMessage(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!err) return fallback;
  const code = errorCode(err);
  const msg = (err as MaybeTrpc).message;
  if (code && GENERIC[code]) return GENERIC[code];
  if (msg && /failed to fetch|networkerror|network request failed|load failed/i.test(msg)) {
    return "You're offline or the connection dropped. Check it and try again.";
  }
  if (msg && code) return msg;
  return msg && msg.length < 160 && !/^\[|TRPCClientError|Unexpected token/.test(msg)
    ? msg
    : fallback;
}
