import 'server-only';
import { appRouter, createTRPCContext } from '@udyamflow/api';
import { auth } from '@udyamflow/auth';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

// Server-side gate for every staff page. Redirects signed-out visitors and
// returns `caller: null` for signed-in non-staff so the layout can show the
// "staff only" page. Data from the tRPC admin router re-checks the role
// itself. Cached per request: the layout and the page share one session read.
export const getStaff = cache(async () => {
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  if (!session) redirect('/sign-in');
  const user = session.user as typeof session.user & { role?: string };
  if (user.role !== 'admin') return { user, caller: null };
  const caller = appRouter.createCaller(await createTRPCContext({ headers: h }));
  return { user, caller };
});

// Signed in but not staff: the layout renders the "staff only" page instead
// of children, so the page just stops here. (Redirecting to /dashboard
// looped, since that page calls this guard too.)
export async function requireStaffCaller() {
  const { caller } = await getStaff();
  if (!caller) notFound();
  return caller;
}

// For pages that query the DB directly (lib/queries.ts) instead of tRPC.
export async function requireStaff() {
  const { user, caller } = await getStaff();
  if (!caller) notFound();
  return user;
}
