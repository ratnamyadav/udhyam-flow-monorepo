'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { trpc } from '@/lib/trpc/react';

export type LocationRow = inferRouterOutputs<AppRouter>['location']['list'][number];

type LocationState = {
  locations: LocationRow[];
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
  /** A location id, or 'all' (only offered when there are several). */
  selectedId: string | 'all';
  /** The selected location — the first one when 'all' is selected. */
  location: LocationRow | null;
  /** The filter value for list queries: undefined when 'all'. */
  filterId: string | undefined;
  setSelected: (id: string | 'all') => void;
};

const Ctx = createContext<LocationState | null>(null);

const storageKey = (orgId: string) => `udyamflow:location:${orgId}`;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

// The location the owner is looking at, remembered per workspace on this
// device. Today, Bookings and Time off all read it.
export function LocationProvider({ orgId, children }: { orgId: string; children: ReactNode }) {
  const query = trpc.location.list.useQuery(undefined, { staleTime: 60_000 });
  const [stored, setStored] = useState<string | null>(null);

  useEffect(() => {
    setStored(read(storageKey(orgId)));
  }, [orgId]);

  const setSelected = useCallback(
    (id: string) => {
      setStored(id);
      try {
        window.localStorage.setItem(storageKey(orgId), id);
      } catch {}
    },
    [orgId],
  );

  const value = useMemo<LocationState>(() => {
    const locations = query.data ?? [];
    const multi = locations.length > 1;
    const match = locations.find((l) => l.id === stored);
    const selectedId: string | 'all' =
      multi && stored === 'all' ? 'all' : (match?.id ?? locations[0]?.id ?? 'all');
    const location =
      selectedId === 'all' ? (locations[0] ?? null) : (match ?? locations[0] ?? null);
    return {
      locations,
      isLoading: query.isLoading,
      error: query.error,
      refetch: () => void query.refetch(),
      selectedId,
      location,
      filterId: selectedId === 'all' ? undefined : selectedId,
      setSelected,
    };
  }, [query.data, query.isLoading, query.error, query.refetch, stored, setSelected]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useActiveLocation(): LocationState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useActiveLocation must be used inside the signed-in app shell');
  return c;
}
