import { useCallback, useMemo, useState } from 'react';
import type { Slot } from '@/components/slot-picker';
import { addDays, todayInTimeZone } from '@/lib/format';

// The server accepts bookings up to 90 days out (BOOKING_HORIZON_DAYS in
// packages/api/src/router/booking.ts) for customers and staff alike; the
// date strip offers today plus 90 days.
export const BOOKING_HORIZON_DAYS = 90;
export const BOOKABLE_DAYS = BOOKING_HORIZON_DAYS + 1;

type Location = { id: string; timezone: string };
type Resource = { id: string; locationId: string };
type Service = { id: string; resourceIds: string[] };

/**
 * Location → person → service → date → time, shared by the public booking
 * flow and staff "New booking". Each pick falls back to the first valid
 * option and clears the picks that depend on it, so the selection can never
 * point at a person from another location or a service they don't offer.
 */
export function useBookingSelection<L extends Location, R extends Resource, S extends Service>({
  locations,
  resources,
  services,
  initialLocationId = null,
  preferLocationsWithResources = false,
}: {
  locations: L[];
  resources: R[];
  services: S[];
  initialLocationId?: string | null;
  /** Public flow: default to a location that has someone bookable. */
  preferLocationsWithResources?: boolean;
}) {
  const [locationId, setLocationId] = useState<string | null>(initialLocationId);
  const [resourceId, setResourceId] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);

  const location =
    locations.find((l) => l.id === locationId) ??
    (preferLocationsWithResources
      ? locations.find((l) => resources.some((r) => r.locationId === l.id))
      : undefined) ??
    locations[0];
  const resourcesHere = useMemo(
    () => resources.filter((r) => r.locationId === location?.id),
    [resources, location?.id],
  );
  const resource = resourcesHere.find((r) => r.id === resourceId) ?? resourcesHere[0];
  // A service with no linked people is offered by everyone.
  const eligibleServices = useMemo(
    () =>
      services.filter(
        (s) => !resource || s.resourceIds.length === 0 || s.resourceIds.includes(resource.id),
      ),
    [services, resource],
  );
  const serviceRequired = eligibleServices.length > 0;
  const service =
    eligibleServices.find((s) => s.id === serviceId) ??
    (eligibleServices.length === 1 ? eligibleServices[0] : undefined);

  const timezone = location?.timezone;
  const today = todayInTimeZone(timezone);
  const lastDay = addDays(today, BOOKING_HORIZON_DAYS);
  const effectiveDate = date && date >= today && date <= lastDay ? date : today;

  const pickLocation = useCallback((id: string) => {
    setLocationId(id);
    setResourceId(null);
    setServiceId(null);
    setDate(null);
    setSlot(null);
  }, []);
  const pickResource = useCallback((id: string) => {
    setResourceId(id);
    setSlot(null);
  }, []);
  const pickService = useCallback((id: string) => {
    setServiceId(id);
    setSlot(null);
  }, []);
  const pickDate = useCallback((d: string) => {
    setDate(d);
    setSlot(null);
  }, []);

  return {
    location,
    resource,
    service,
    resourcesHere,
    eligibleServices,
    serviceRequired,
    timezone,
    date: effectiveDate,
    slot,
    /** Location, person and (when needed) service are chosen: times can load. */
    ready: !!location && !!resource && (!serviceRequired || !!service),
    pickLocation,
    pickResource,
    pickService,
    pickDate,
    pickSlot: setSlot,
    clearSlot: useCallback(() => setSlot(null), []),
  };
}
