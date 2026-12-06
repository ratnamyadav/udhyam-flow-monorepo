import 'server-only';
import { appRouter, createTRPCContext } from '@udyamflow/api';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { cache } from 'react';

// Server-side tRPC caller for use in React Server Components.
// `cache()` keeps the context per-request, so multiple RSC reads share one session lookup.
const createContext = cache(async () => {
  const reqHeaders = new Headers(await headers());
  reqHeaders.set('x-trpc-source', 'rsc');
  // Deferred work (outbox delivery) runs after the render, like the route.
  return createTRPCContext({ headers: reqHeaders, defer: (task) => after(task) });
});

export const trpcServer = cache(async () => appRouter.createCaller(await createContext()));
