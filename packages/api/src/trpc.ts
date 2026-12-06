import { randomUUID } from 'node:crypto';
import { initTRPC, TRPCError } from '@trpc/server';
import { auth } from '@udyamflow/auth';
import { db, schema } from '@udyamflow/db';
import { and, asc, eq } from 'drizzle-orm';
import superjson from 'superjson';
import { ZodError } from 'zod';
import { log } from './lib/log';

type Session = Awaited<ReturnType<typeof auth.api.getSession>>;
type Membership = { organizationId: string; role: string };

export type Context = {
  db: typeof db;
  session: Session;
  headers: Headers;
  /** Correlates logs for one HTTP request (`x-request-id` or generated). */
  requestId?: string;
  /**
   * Runs work after the response has been sent — Next's `after()` in the
   * route handler. Without it (tests, scripts) the work runs inline before
   * the procedure returns. Use `runAfterResponse` rather than calling it.
   */
  defer?: (task: () => Promise<unknown>) => void;
  /** Per-request memo (membership lookups shared by a batch). */
  cache?: Map<string, Promise<unknown>>;
};

export function requestIdFrom(headers: Headers): string {
  const given = headers.get('x-request-id')?.trim();
  return given && /^[\w.:-]{1,128}$/.test(given) ? given : randomUUID();
}

// BetterAuth reads the session from a cookie or a bearer token (mobile).
// Anonymous traffic (the public booking page, webhooks' tRPC siblings)
// carries neither, so skip the lookup entirely.
function mayHaveSession(headers: Headers): boolean {
  return !!headers.get('cookie') || !!headers.get('authorization');
}

export async function createTRPCContext(opts: {
  headers: Headers;
  requestId?: string;
  defer?: Context['defer'];
}): Promise<Context> {
  const session = mayHaveSession(opts.headers)
    ? await auth.api.getSession({ headers: opts.headers })
    : null;
  return {
    db,
    session,
    headers: opts.headers,
    requestId: opts.requestId ?? requestIdFrom(opts.headers),
    defer: opts.defer,
    cache: new Map(),
  };
}

/**
 * Work that should not hold up the response (deliver the notification
 * outbox, …). Errors are logged, never thrown to the caller.
 */
export async function runAfterResponse(
  ctx: Pick<Context, 'defer'>,
  label: string,
  task: () => Promise<unknown>,
): Promise<void> {
  const safe = () =>
    task().catch((err) => {
      log.error('after_response.failed', { label, err });
    });
  if (ctx.defer) ctx.defer(safe);
  else await safe();
}

// "customerEmail" → "Customer email".
function fieldLabel(path: readonly PropertyKey[]): string {
  const key = [...path].reverse().find((p): p is string => typeof p === 'string');
  if (!key) return '';
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Input validation failures carry the raw zod issue list (JSON) as their
 * message, which every client renders as-is. Replace it with sentences like
 * "Customer email: Invalid email address". Field-level detail stays in
 * `data.zodError` for forms that map errors onto inputs.
 */
export function readableZodMessage(error: ZodError): string {
  const lines = error.issues.map((issue) => {
    const label = fieldLabel(issue.path);
    return label ? `${label}: ${issue.message}` : issue.message;
  });
  return [...new Set(lines)].slice(0, 2).join('. ');
}

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const zod = error.cause instanceof ZodError ? error.cause : null;
    return {
      ...shape,
      message: zod ? readableZodMessage(zod) : shape.message,
      data: {
        ...shape.data,
        zodError: zod ? zod.flatten() : null,
      },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.session?.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED' });
  }
  return next({ ctx: { ...ctx, session: ctx.session, user: ctx.session.user } });
});

export type TenantRole = 'owner' | 'admin' | 'member';

// Resolves the caller's organization and verifies they're still a member —
// a session's `activeOrganizationId` can outlive the membership (removed
// from the team) and must not keep granting access. Sessions without an
// active org (older sessions, mobile) fall back to the user's first
// membership rather than failing closed.
export const tenantProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const activeOrgId = ctx.session.session.activeOrganizationId ?? null;
  const lookup = async () =>
    ctx.db
      .select({ organizationId: schema.member.organizationId, role: schema.member.role })
      .from(schema.member)
      .where(
        activeOrgId
          ? and(
              eq(schema.member.userId, ctx.user.id),
              eq(schema.member.organizationId, activeOrgId),
            )
          : eq(schema.member.userId, ctx.user.id),
      )
      .orderBy(asc(schema.member.createdAt))
      .limit(1);
  // A batched request runs several tenant procedures; look the membership
  // up once. Only hits are kept, so a procedure that creates the
  // membership (onboarding) isn't shadowed by an earlier miss.
  const key = `membership:${ctx.user.id}:${activeOrgId ?? ''}`;
  let pending = ctx.cache?.get(key) as Promise<Membership[]> | undefined;
  if (!pending) {
    pending = lookup();
    ctx.cache?.set(key, pending);
    pending.then(
      (rows) => {
        if (!rows.length) ctx.cache?.delete(key);
      },
      () => ctx.cache?.delete(key),
    );
  }
  const memberships = await pending;
  const membership = memberships[0];
  if (!membership) {
    throw new TRPCError({
      code: activeOrgId ? 'FORBIDDEN' : 'PRECONDITION_FAILED',
      message: activeOrgId
        ? 'You are no longer a member of this workspace.'
        : 'No active organization. Run onboarding first.',
    });
  }
  return next({
    ctx: {
      ...ctx,
      organizationId: membership.organizationId,
      role: membership.role as TenantRole,
    },
  });
});

// Owner/admin-only mutations: settings, payments, catalog, refunds.
export const tenantAdminProcedure = tenantProcedure.use(({ ctx, next }) => {
  if (ctx.role !== 'owner' && ctx.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Only owners and admins can do this.' });
  }
  return next();
});

// Platform staff (the internal admin app). `user.role` is a server-only
// field — BetterAuth's `input: false` stops users from setting it.
export const platformAdminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if ((ctx.user as { role?: string }).role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admins only.' });
  }
  return next();
});
