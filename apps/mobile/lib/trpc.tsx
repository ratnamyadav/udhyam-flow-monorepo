import {
  focusManager,
  onlineManager,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { httpBatchLink, loggerLink, TRPCClientError } from '@trpc/client';
import { createTRPCReact } from '@trpc/react-query';
import type { AppRouter } from '@udyamflow/api';
import * as Network from 'expo-network';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import superjson from 'superjson';
import { expoAuthClient } from '@/lib/auth';
import { AUTH_URL } from './env';

export const trpc = createTRPCReact<AppRouter>();

/** tRPC error code (`'CONFLICT'`, `'PRECONDITION_FAILED'`, …) of an unknown error. */
export function trpcErrorCode(error: unknown): string | undefined {
  if (error instanceof TRPCClientError) {
    const data = error.data as { code?: string } | undefined;
    return data?.code;
  }
  return undefined;
}

const NETWORK_ERROR = /network request failed|failed to fetch|network error|aborted|timeout/i;

/**
 * Copy a person can act on for a failed query / mutation. Server (tRPC)
 * errors carry messages written for people; transport failures and anything
 * else get a plain sentence instead of an SDK string.
 */
export function errorMessage(
  error: unknown,
  fallback = 'Something went wrong. Try again.',
): string {
  if (error instanceof TRPCClientError) {
    const code = trpcErrorCode(error);
    if (!code || NETWORK_ERROR.test(error.message)) {
      return "Couldn't reach UdyamFlow. Check your connection and try again.";
    }
    if (code === 'INTERNAL_SERVER_ERROR') return fallback;
    if (code === 'TOO_MANY_REQUESTS') return error.message || 'Too many tries. Wait a minute.';
    return error.message || fallback;
  }
  if (error instanceof Error && NETWORK_ERROR.test(error.message)) {
    return "Couldn't reach UdyamFlow. Check your connection and try again.";
  }
  return fallback;
}

// Refetch stale queries when the app returns to the foreground, and pause /
// resume them with connectivity. (React Native has no window focus or
// navigator.onLine for TanStack Query to listen to.)
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
    return () => sub.remove();
  });
  onlineManager.setEventListener((setOnline) => {
    const sub = Network.addNetworkStateListener((state) => setOnline(state.isConnected !== false));
    return () => sub.remove();
  });
}

/**
 * Refetches when a tab or screen comes back into focus (not on the first
 * focus, which the query's own mount fetch covers).
 */
export function useRefreshOnFocus(refetch: () => unknown) {
  const first = useRef(true);
  const latest = useRef(refetch);
  latest.current = refetch;
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void latest.current();
    }, []),
  );
}

/**
 * Tenant procedures throw PRECONDITION_FAILED when the user has no
 * organization at all (the server already falls back to the first membership
 * when none is active). Queries that handle this themselves opt out of the
 * global redirect with `meta: { handlesNoOrganization: true }`.
 */
export function isNoOrganizationError(error: unknown): boolean {
  return trpcErrorCode(error) === 'PRECONDITION_FAILED';
}

const NON_RETRYABLE = new Set([
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PRECONDITION_FAILED',
  'TOO_MANY_REQUESTS',
]);

function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError(error, query) {
        if (query.meta?.handlesNoOrganization) return;
        if (isNoOrganizationError(error)) router.replace('/no-organization');
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) => {
          const code = trpcErrorCode(error);
          if (code && NON_RETRYABLE.has(code)) return false;
          return failureCount < 1;
        },
      },
    },
  });
}

export function TRPCProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  const { data: session, isPending } = expoAuthClient.useSession();
  useResetCacheOnScopeChange(queryClient, session, isPending);

  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        loggerLink({
          enabled: (op) =>
            process.env.NODE_ENV === 'development' ||
            (op.direction === 'down' && op.result instanceof Error),
        }),
        httpBatchLink({
          url: `${AUTH_URL}/api/trpc`,
          transformer: superjson,
          // BetterAuth's Expo plugin keeps the session cookies in SecureStore
          // and exposes them as a ready-made `Cookie` header value. Native has
          // no cookie jar we want involved, so never send ambient credentials.
          headers() {
            const cookie = expoAuthClient.getCookie();
            return cookie ? { Cookie: cookie } : {};
          },
          fetch: (url, options) => fetch(url, { ...options, credentials: 'omit' }),
        }),
      ],
    }),
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}

// Drops cached data when the signed-in user or active workspace changes, so
// one account never sees another's data. The provider and navigation stay
// mounted (remounting them would lose in-flight navigation, e.g. sign-in's
// redirect); the cache is reset instead and active queries refetch.
function useResetCacheOnScopeChange(
  queryClient: QueryClient,
  session:
    | { user: { id: string }; session: { activeOrganizationId?: string | null } }
    | null
    | undefined,
  isPending: boolean,
) {
  const scope = isPending
    ? null
    : `${session?.user.id ?? 'guest'}:${session?.session.activeOrganizationId ?? ''}`;
  const settled = useRef<string | null>(null);
  useEffect(() => {
    if (scope === null) return;
    const previous = settled.current;
    settled.current = scope;
    if (previous === null || previous === scope) return;
    void queryClient.cancelQueries().then(() => {
      queryClient.removeQueries({ type: 'inactive' });
      return queryClient.resetQueries({ type: 'active' });
    });
  }, [scope, queryClient]);
}
