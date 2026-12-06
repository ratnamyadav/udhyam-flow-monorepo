import * as Sentry from '@sentry/nextjs';
import { TRPCError } from '@trpc/server';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter, createTRPCContext, log, requestIdFrom, withLogContext } from '@udyamflow/api';
import { after } from 'next/server';

// Every log line written while handling the request carries its request id
// (also echoed back as `x-request-id`). Work a procedure defers with
// `runAfterResponse` (outbox delivery, …) runs in Next's `after()`, once the
// response has been sent.
const handler = async (req: Request) => {
  const requestId = requestIdFrom(req.headers);
  const res = await withLogContext({ requestId }, () =>
    fetchRequestHandler({
      endpoint: '/api/trpc',
      req,
      router: appRouter,
      createContext: () =>
        createTRPCContext({
          headers: req.headers,
          requestId,
          defer: (task) => after(() => withLogContext({ requestId }, task)),
        }),
      onError({ error, path, type }) {
        // Expected outcomes (validation, auth, not found, conflicts) are not
        // incidents. INTERNAL_SERVER_ERROR is anything a procedure threw that
        // wasn't a TRPCError (its `cause` is the original error); BAD_GATEWAY
        // is a provider that timed out or failed. Both are logged and sent
        // to Sentry with the original error.
        if (error.code !== 'INTERNAL_SERVER_ERROR' && error.code !== 'BAD_GATEWAY') return;
        const original = error.cause && !(error.cause instanceof TRPCError) ? error.cause : error;
        const fields = { path, type, code: error.code, err: original };
        if (error.code === 'BAD_GATEWAY') log.warn('trpc.upstream_error', fields);
        else log.error('trpc.error', fields);
        Sentry.captureException(original, {
          level: error.code === 'BAD_GATEWAY' ? 'warning' : 'error',
          tags: { trpcPath: path ?? 'unknown', trpcType: type, requestId },
        });
      },
    }),
  );
  res.headers.set('x-request-id', requestId);
  return res;
};

export { handler as GET, handler as POST };
